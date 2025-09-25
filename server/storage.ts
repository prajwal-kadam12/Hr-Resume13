import { type Resume, type InsertResume, resumes } from "@shared/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, desc, or, ilike, and, gte, sql, count, avg } from "drizzle-orm";
import pool from "./db";

const db = drizzle(pool);

export interface ResumeStats {
  totalResumes: number;
  resumesWithNames: number;
  resumesWithEmails: number;
  avgFileSize: number;
  fileTypeBreakdown: { fileType: string; count: number }[];
  recentUploads: number;
}

export interface IStorage {
  getResume(id: string): Promise<Resume | undefined>;
  getAllResumes(): Promise<Resume[]>;
  createResume(resume: InsertResume): Promise<Resume>;
  deleteResume(id: string): Promise<void>;
  searchResumes(query: string): Promise<Resume[]>;
  searchByName(name: string): Promise<Resume[]>;
  filterByFileType(fileType: string): Promise<Resume[]>;
  filterByEmailDomain(domain: string): Promise<Resume[]>;
  getRecentUploads(days: number): Promise<Resume[]>;
  getResumeStats(): Promise<ResumeStats>;
  advancedSearch(filters: {
    name?: string;
    email?: string;
    fileType?: string;
    position?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Promise<Resume[]>;
}

export class PostgresStorage implements IStorage {
  async getResume(id: string): Promise<Resume | undefined> {
    const result = await db
      .select()
      .from(resumes)
      .where(eq(resumes.id, id))
      .limit(1);
    return result[0];
  }

  async getAllResumes(): Promise<Resume[]> {
    const result = await db
      .select()
      .from(resumes)
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async createResume(insertResume: InsertResume): Promise<Resume> {
    const result = await db
      .insert(resumes)
      .values(insertResume)
      .returning();
    return result[0];
  }

  async deleteResume(id: string): Promise<void> {
    await db
      .delete(resumes)
      .where(eq(resumes.id, id));
  }

  async searchResumes(query: string): Promise<Resume[]> {
    const result = await db
      .select()
      .from(resumes)
      .where(
        or(
          ilike(resumes.originalName, `%${query}%`),
          ilike(resumes.candidateName, `%${query}%`),
          ilike(resumes.position, `%${query}%`)
        )
      )
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async searchByName(name: string): Promise<Resume[]> {
    const result = await db
      .select()
      .from(resumes)
      .where(ilike(resumes.candidateName, `%${name}%`))
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async filterByFileType(fileType: string): Promise<Resume[]> {
    const result = await db
      .select()
      .from(resumes)
      .where(eq(resumes.fileType, fileType))
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async filterByEmailDomain(domain: string): Promise<Resume[]> {
    const result = await db
      .select()
      .from(resumes)
      .where(ilike(resumes.email, `%@${domain}`))
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async getRecentUploads(days: number = 7): Promise<Resume[]> {
    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - days);
    
    const result = await db
      .select()
      .from(resumes)
      .where(gte(resumes.uploadedAt, daysAgo))
      .orderBy(desc(resumes.uploadedAt));
    return result;
  }

  async getResumeStats(): Promise<ResumeStats> {
    // Get basic stats
    const statsResult = await db
      .select({
        totalResumes: count(resumes.id),
        resumesWithNames: sql<number>`COUNT(CASE WHEN ${resumes.candidateName} IS NOT NULL THEN 1 END)`,
        resumesWithEmails: sql<number>`COUNT(CASE WHEN ${resumes.email} IS NOT NULL THEN 1 END)`,
        avgFileSize: avg(resumes.fileSize)
      })
      .from(resumes);

    // Get file type breakdown
    const fileTypeResult = await db
      .select({
        fileType: resumes.fileType,
        count: count(resumes.id)
      })
      .from(resumes)
      .groupBy(resumes.fileType);

    // Get recent uploads (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const recentResult = await db
      .select({
        count: count(resumes.id)
      })
      .from(resumes)
      .where(gte(resumes.uploadedAt, sevenDaysAgo));

    const stats = statsResult[0];
    
    return {
      totalResumes: Number(stats.totalResumes) || 0,
      resumesWithNames: Number(stats.resumesWithNames) || 0,
      resumesWithEmails: Number(stats.resumesWithEmails) || 0,
      avgFileSize: Number(stats.avgFileSize) || 0,
      fileTypeBreakdown: fileTypeResult.map(ft => ({
        fileType: ft.fileType,
        count: Number(ft.count)
      })),
      recentUploads: Number(recentResult[0]?.count) || 0
    };
  }

  async advancedSearch(filters: {
    name?: string;
    email?: string;
    fileType?: string;
    position?: string;
    dateFrom?: Date;
    dateTo?: Date;
  }): Promise<Resume[]> {
    const conditions = [];
    
    if (filters.name) {
      conditions.push(ilike(resumes.candidateName, `%${filters.name}%`));
    }
    
    if (filters.email) {
      conditions.push(ilike(resumes.email, `%${filters.email}%`));
    }
    
    if (filters.fileType) {
      conditions.push(eq(resumes.fileType, filters.fileType));
    }
    
    if (filters.position) {
      conditions.push(ilike(resumes.position, `%${filters.position}%`));
    }
    
    if (filters.dateFrom) {
      conditions.push(gte(resumes.uploadedAt, filters.dateFrom));
    }
    
    if (filters.dateTo) {
      conditions.push(sql`${resumes.uploadedAt} <= ${filters.dateTo.toISOString()}`);
    }

    const result = await db
      .select()
      .from(resumes)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(resumes.uploadedAt));
    
    return result;
  }
}

export const storage = new PostgresStorage();

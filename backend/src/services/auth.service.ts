import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/index.js';
import { User } from '../types/models.js';

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(fastify: FastifyInstance, user: User): string {
  return fastify.jwt.sign({ sub: user.id, role: user.role });
}

export function createUser(
  email: string,
  username: string,
  passwordHash: string,
  role: 'USER' | 'ADMIN'
): User {
  const db = getDb();
  const now = Date.now();
  const id = uuidv4();
  db.prepare(
    `INSERT INTO users (id, email, username, password, role, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, email, username, passwordHash, role, now, now);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User;
}

export function findUserByEmail(email: string): User | undefined {
  return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as User | undefined;
}

export function findUserById(id: string): User | undefined {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
}

export function countUsers(): number {
  const row = getDb().prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  return row.c;
}

export function getAllUsers(): Omit<User, 'password'>[] {
  return getDb()
    .prepare('SELECT id, email, username, role, created_at, updated_at FROM users ORDER BY created_at ASC')
    .all() as Omit<User, 'password'>[];
}

export function deleteUser(id: string): void {
  getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
}

export function updateUserRole(id: string, role: 'USER' | 'ADMIN'): void {
  getDb()
    .prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?')
    .run(role, Date.now(), id);
}

import "server-only";
import { sql } from "@/lib/db";
import { applyThreadAction } from "@/lib/mail/gmail";

/**
 * Applies the mail actions queued in mail_action_queue (archive or mark as
 * read, decided by Claude or ChatGPT while reviewing the inbox), oldest
 * first, until the deadline. Each row is done once: done_at on success,
 * error when Gmail refused (a conversation that no longer exists, an account
 * that needs reconnecting). Never throws.
 */
export async function runMailActionQueue(options: { deadline: number; limit?: number }): Promise<{ applied: number; errors: string[] }> {
  const result = { applied: 0, errors: [] as string[] };
  try {
    const rows = await sql<{ id: string; accountId: string; gmailThreadId: string; action: "archive" | "read" }[]>`
      select q.id, q.account_id, q.gmail_thread_id, q.action
        from mail_action_queue q join gmail_accounts a on a.id = q.account_id
       where q.done_at is null and q.error is null and a.status = 'active' and not a.monitor_only
       order by q.requested_at
       limit ${options.limit ?? 150}`;
    for (const row of rows) {
      if (Date.now() >= options.deadline) break;
      try {
        await applyThreadAction(row.accountId, row.gmailThreadId, row.action);
        await sql`update mail_action_queue set done_at = now() where id = ${row.id}`;
        result.applied++;
      } catch (error) {
        const message = (error instanceof Error ? error.message : String(error)).slice(0, 300);
        await sql`update mail_action_queue set error = ${message} where id = ${row.id}`;
        result.errors.push(message);
      }
    }
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : String(error));
  }
  return result;
}

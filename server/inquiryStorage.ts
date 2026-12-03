import fs from 'fs';
import path from 'path';
import { sendInquiryEmail } from '../api/mailer.js';

export interface StoredInquiry {
  id: string;
  timestamp: string;
  name: string;
  email: string;
  projectType: string;
  budget: string;
  description: string;
  ipHash: string;
  userAgent?: string;
  status: 'new' | 'reviewed' | 'closed';
}

export interface PersistenceResult {
  stored: boolean;
  provider: 'supabase' | 'filesystem' | 'none';
  emailDispatched: boolean;
  inquiryId: string;
  details?: string;
}

const isLocalDevelopment = process.env.NODE_ENV !== 'production'
  && !process.env.VERCEL
  && !process.env.AWS_LAMBDA_FUNCTION_NAME;

function localInboxPath(): string {
  return path.join(path.resolve(process.cwd(), 'server/data'), 'inquiries.json');
}

function updateLocalEmailStatus(inquiryId: string, emailStatus: string, emailError: string | null): void {
  const filePath = localInboxPath();
  const inquiries = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  if (!Array.isArray(inquiries)) throw new Error('Invalid local inbox data.');
  const index = inquiries.findIndex((inquiry: StoredInquiry) => inquiry.id === inquiryId);
  if (index < 0) return;
  inquiries[index] = { ...inquiries[index], emailStatus, emailError };
  fs.writeFileSync(filePath, JSON.stringify(inquiries, null, 2), 'utf-8');
}

export async function persistInquiry(record: StoredInquiry): Promise<PersistenceResult> {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  let stored = false;
  let provider: PersistenceResult['provider'] = 'none';

  if (supabaseUrl && serviceRoleKey) {
    try {
      const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/inquiries`, {
        method: 'POST',
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          id: record.id,
          timestamp: record.timestamp,
          created_at: record.timestamp,
          name: record.name,
          email: record.email,
          project_type: record.projectType,
          budget: record.budget,
          description: record.description,
          ip_hash: record.ipHash,
          user_agent: record.userAgent || '',
          status: record.status,
          email_status: 'pending',
        }),
      });

      if (response.ok) {
        stored = true;
        provider = 'supabase';
      } else {
        console.error(`[DESTRUST10N Storage] Supabase insert failed with HTTP ${response.status}.`);
      }
    } catch {
      console.error('[DESTRUST10N Storage] Supabase insert request failed.');
    }
  }

  if (!stored && isLocalDevelopment) {
    try {
      const filePath = localInboxPath();
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const inquiries = fs.existsSync(filePath)
        ? JSON.parse(fs.readFileSync(filePath, 'utf-8'))
        : [];
      if (!Array.isArray(inquiries)) throw new Error('Invalid local inbox data.');
      inquiries.push(record);
      fs.writeFileSync(filePath, JSON.stringify(inquiries, null, 2), 'utf-8');
      stored = true;
      provider = 'filesystem';
    } catch {
      console.error('[DESTRUST10N Storage] Local development storage failed.');
    }
  }

  if (!stored) {
    return {
      stored: false,
      provider: 'none',
      emailDispatched: false,
      inquiryId: record.id,
      details: 'Configure Supabase and apply the inquiries database migration.',
    };
  }

  const emailResult = await sendInquiryEmail(record);
  try {
    if (provider === 'supabase' && supabaseUrl && serviceRoleKey) {
      const response = await fetch(
        `${supabaseUrl.replace(/\/$/, '')}/rest/v1/inquiries?id=eq.${encodeURIComponent(record.id)}`,
        {
          method: 'PATCH',
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            email_status: emailResult.success ? 'sent' : emailResult.provider === 'none' ? 'skipped' : 'failed',
            email_error: emailResult.success ? null : emailResult.error || null,
            email_recipient: emailResult.recipient,
            email_sent_at: emailResult.sentAt || null,
          }),
        },
      );
      if (!response.ok) {
        console.error(`[DESTRUST10N Storage] Supabase email status update failed with HTTP ${response.status}.`);
      }
    } else if (provider === 'filesystem') {
      updateLocalEmailStatus(
        record.id,
        emailResult.success ? 'sent' : emailResult.provider === 'none' ? 'skipped' : 'failed',
        emailResult.success ? null : emailResult.error || null,
      );
    }
  } catch {
    console.error('[DESTRUST10N Storage] Email status update failed.');
  }

  return {
    stored: true,
    provider,
    emailDispatched: emailResult.success,
    inquiryId: record.id,
  };
}

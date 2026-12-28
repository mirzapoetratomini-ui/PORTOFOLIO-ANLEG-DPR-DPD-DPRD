import {
  DEFAULT_POSTS,
  DEFAULT_PROMISES,
  DEFAULT_REGIONS,
  DEFAULT_SCHEDULES,
  DEFAULT_SITE_CONFIG,
} from '../data/seedData';
import type {
  ApiKeyRecord,
  ApiKeyScope,
  Aspiration,
  AspirationCategory,
  AspirationLog,
  AspirationPriority,
  AspirationStatus,
  Assistance,
  AuditLog,
  BankContactItem,
  BeneficiaryGroup,
  CampaignPromise,
  GroupMember,
  NewsScope,
  Post,
  Program,
  PublicSchedule,
  Region,
  SiteConfig,
  StaffRole,
  StaffUser,
  TicketLookup,
  Visit,
  Volunteer,
} from '../types';

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  regionIds: string[];
  active: boolean;
}

export interface AuthStatus {
  needsSetup: boolean;
  dbEngine: 'mysql' | 'sqlite';
  adminEnvConfigured: boolean;
}

// Held strictly in JS memory — never stored in localStorage or sessionStorage
let inMemoryToken: string | null = null;

export function setSessionToken(token: string | null) {
  inMemoryToken = token;
}

export function getSessionToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  const response = await fetch(path, { ...options, headers });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Permintaan gagal (${response.status})`);
  }
  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  return apiRequest<AuthStatus>('/api/auth/status');
}

export async function setupInitialAdmin(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: SessionUser; dbEngine: 'mysql' | 'sqlite' }> {
  const result = await apiRequest<{ token: string; user: SessionUser; dbEngine: 'mysql' | 'sqlite' }>(
    '/api/auth/setup',
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
  setSessionToken(result.token);
  return result;
}

export async function loginWithPassword(
  email: string,
  password: string
): Promise<{ token: string; user: SessionUser; dbEngine: 'mysql' | 'sqlite' }> {
  const result = await apiRequest<{ token: string; user: SessionUser; dbEngine: 'mysql' | 'sqlite' }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }
  );
  setSessionToken(result.token);
  return result;
}

export async function fetchCurrentUser(): Promise<{ user: SessionUser; dbEngine: 'mysql' | 'sqlite' } | null> {
  if (!inMemoryToken) return null;
  try {
    return await apiRequest<{ user: SessionUser; dbEngine: 'mysql' | 'sqlite' }>('/api/auth/me');
  } catch {
    setSessionToken(null);
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  try {
    if (inMemoryToken) {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setSessionToken(null);
  }
}

export async function fetchPublicPortfolioData(): Promise<{
  siteConfig: SiteConfig;
  regions: Region[];
  promises: CampaignPromise[];
  posts: Post[];
  schedules: PublicSchedule[];
}> {
  try {
    const data = await apiRequest<{
      siteConfig: SiteConfig | null;
      regions: Region[];
      promises: CampaignPromise[];
      posts: Post[];
      schedules: PublicSchedule[];
    }>('/api/public/portfolio');
    return {
      siteConfig: data.siteConfig || DEFAULT_SITE_CONFIG,
      regions: data.regions?.length ? data.regions : DEFAULT_REGIONS,
      promises: data.promises?.length ? data.promises : DEFAULT_PROMISES,
      posts: data.posts?.length ? data.posts : DEFAULT_POSTS,
      schedules: data.schedules?.length ? data.schedules : DEFAULT_SCHEDULES,
    };
  } catch {
    return {
      siteConfig: DEFAULT_SITE_CONFIG,
      regions: DEFAULT_REGIONS,
      promises: DEFAULT_PROMISES,
      posts: DEFAULT_POSTS,
      schedules: DEFAULT_SCHEDULES,
    };
  }
}

export async function submitPublicAspiration(input: {
  reporterName: string;
  reporterContact: string;
  regionId: string;
  regionName: string;
  category: AspirationCategory;
  title: string;
  description: string;
  source?: 'Publik' | 'Reses' | 'Lapangan';
}): Promise<{ id: string; ticketNumber: string; verifyCode: string }> {
  return apiRequest('/api/public/aspirations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function checkPublicTicket(
  ticketNumber: string,
  verifyCode: string
): Promise<TicketLookup | null> {
  const data = await apiRequest<{ result: TicketLookup | null }>('/api/public/tickets/check', {
    method: 'POST',
    body: JSON.stringify({ ticketNumber, verifyCode }),
  });
  return data.result;
}

export async function registerPublicVolunteer(input: {
  name: string;
  contact: string;
  regionId: string;
  regionName: string;
  roleTitle: string;
  skills: string;
}): Promise<string> {
  const data = await apiRequest<{ id: string }>('/api/public/volunteers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.id;
}

export async function fetchDashboardBundle() {
  return apiRequest<{
    aspirations: Aspiration[];
    aspirationLogs: AspirationLog[];
    visits: Visit[];
    volunteers: Volunteer[];
    groups: BeneficiaryGroup[];
    programs: Program[];
    assistances: Assistance[];
    posts: Post[];
    regions: Region[];
    schedules: PublicSchedule[];
    staffUsers: StaffUser[];
    auditLogs: AuditLog[];
  }>('/api/dashboard/bundle');
}

export async function updateAspirationStatus(params: {
  aspiration: Aspiration;
  newStatus: AspirationStatus;
  note: string;
  priority: AspirationPriority;
  estimatedBudget: number;
  assigneeName: string;
}) {
  return apiRequest(`/api/aspirations/${encodeURIComponent(params.aspiration.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      newStatus: params.newStatus,
      note: params.note,
      priority: params.priority,
      estimatedBudget: params.estimatedBudget,
      assigneeName: params.assigneeName,
    }),
  });
}

export async function createVisitRecord(input: Omit<Visit, 'id' | 'createdAt' | 'createdByUid'>) {
  return apiRequest<{ id: string }>('/api/visits', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createRegionRecord(input: Omit<Region, 'id'>) {
  return apiRequest<{ id: string }>('/api/regions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateVolunteerStatus(
  volunteer: Volunteer,
  status: 'Menunggu' | 'Disetujui' | 'Nonaktif'
) {
  return apiRequest(`/api/volunteers/${encodeURIComponent(volunteer.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function createGroupRecord(input: Omit<BeneficiaryGroup, 'id' | 'createdAt'>) {
  return apiRequest<{ id: string }>('/api/groups', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  const data = await apiRequest<{ members: GroupMember[] }>(
    `/api/groups/${encodeURIComponent(groupId)}/members`
  );
  return data.members;
}

export async function addGroupMember(
  groupId: string,
  input: { name: string; rawNik: string; roleInGroup: string; contactPhone: string; consentContact?: boolean }
) {
  return apiRequest<{ id: string }>(`/api/groups/${encodeURIComponent(groupId)}/members`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createProgramRecord(input: Omit<Program, 'id'>) {
  return apiRequest<{ id: string }>('/api/programs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createAssistanceRecord(input: Omit<Assistance, 'id' | 'createdAt'>) {
  return apiRequest<{ id: string }>('/api/assistances', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function savePostRecord(post: Omit<Post, 'id'>) {
  return apiRequest<{ id: string }>('/api/posts', {
    method: 'POST',
    body: JSON.stringify(post),
  });
}

export async function scrapeNewsUrl(input: {
  url: string;
  scope: Extract<NewsScope, 'Nasional' | 'Lokal'>;
  regionName?: string;
}): Promise<{ id: string; updated: boolean; post: Post }> {
  return apiRequest('/api/news/scrape', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function refreshScrapedNews(): Promise<{ updated: number; failed: number; total: number }> {
  return apiRequest('/api/news/scrape-all', { method: 'POST' });
}

export async function fetchBankContacts(): Promise<BankContactItem[]> {
  const data = await apiRequest<{ contacts: BankContactItem[] }>('/api/contacts');
  return data.contacts;
}

export async function deletePostRecord(id: string) {
  return apiRequest(`/api/posts/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveSiteConfigRecord(config: SiteConfig) {
  return apiRequest('/api/site-config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export async function saveStaffUserRecord(input: {
  name: string;
  email: string;
  role: StaffRole;
  regionIds: string[];
  password?: string;
}) {
  return apiRequest<{ id: string }>('/api/users', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function seedInitialWorkspaceData() {
  return apiRequest('/api/seed', { method: 'POST' });
}

export async function fetchApiKeys(): Promise<ApiKeyRecord[]> {
  const data = await apiRequest<{ keys: ApiKeyRecord[] }>('/api/admin/api-keys');
  return data.keys;
}

export async function createApiKey(input: {
  name: string;
  roleBinding: StaffRole;
  scopes: ApiKeyScope[];
  expiresDays: number;
}): Promise<{ apiKey: string; record: ApiKeyRecord }> {
  return apiRequest('/api/admin/api-keys', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function toggleApiKey(id: string, active: boolean): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/api-keys/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export async function deleteApiKey(id: string): Promise<{ ok: boolean }> {
  return apiRequest(`/api/admin/api-keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function checkV1Health(): Promise<{
  ok: boolean;
  service: string;
  version: string;
  dbEngine: 'mysql' | 'sqlite';
  timestamp: string;
}> {
  return apiRequest('/api/v1/health');
}

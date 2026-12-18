/** Contracts the tool gateway needs from Worknation and the Outsource Global ERP. */

export interface Candidate {
  id: string;
  first_name: string;
  phone: string;
  email: string;
  /** "customer_service_representative" or "other" (drives the script branch). */
  applied_role: string;
  documents_submitted: boolean;
  missing_documents: string[];
  site_city: string;
}

export interface Site {
  city: string;
  address: string;
}

export interface Training {
  duration: string;
  start_time: string;
  start_date?: string;
}

export interface Requisition {
  id: string;
  role_title: string;
  site: Site;
  training: Training;
}

export interface InterviewSlot {
  id: string;
  starts_at: string;
  site_city: string;
}

export interface Booking {
  booking_id: string;
  slot: InterviewSlot;
}

export interface WorknationAdapter {
  getCandidate(candidateId: string): Promise<Candidate>;
  findCandidateByPhone(phone: string): Promise<Candidate | null>;
  saveScreeningAnswers(candidateId: string, answers: Record<string, unknown>): Promise<void>;
  listInterviewSlots(siteCity: string, preferred?: string): Promise<InterviewSlot[]>;
  bookInterview(candidateId: string, slotId: string): Promise<Booking>;
  sendInterviewInvite(candidateId: string, bookingId: string): Promise<{ sent: true; to: string }>;
  updateStatus(candidateId: string, status: string, reason?: string): Promise<void>;
}

export interface ErpAdapter {
  getRequisition(requisitionId: string): Promise<Requisition>;
}

export interface Adapters {
  worknation: WorknationAdapter;
  erp: ErpAdapter;
}

export class NotFound extends Error {}
export class NotConfigured extends Error {}

import { demoCandidates, demoRequisitions, demoSlots } from "./fixtures.ts";
import {
  NotFound,
  type Adapters,
  type Booking,
  type Candidate,
  type ErpAdapter,
  type WorknationAdapter,
} from "./types.ts";

/** In-memory Worknation used for tests and the demo. Records every write so the demo UI can show it. */
export class MockWorknation implements WorknationAdapter {
  candidates = new Map<string, Candidate>(demoCandidates.map((c) => [c.id, structuredClone(c)]));
  answers = new Map<string, Record<string, unknown>>();
  bookings = new Map<string, Booking>();
  invites: { candidateId: string; bookingId: string; to: string }[] = [];
  statuses: { candidateId: string; status: string; reason?: string }[] = [];
  private bookedSlots = new Set<string>();

  async getCandidate(id: string) {
    const c = this.candidates.get(id);
    if (!c) throw new NotFound(`candidate ${id}`);
    return c;
  }

  async findCandidateByPhone(phone: string) {
    return [...this.candidates.values()].find((c) => c.phone === phone) ?? null;
  }

  async saveScreeningAnswers(id: string, answers: Record<string, unknown>) {
    await this.getCandidate(id);
    this.answers.set(id, { ...(this.answers.get(id) ?? {}), ...answers });
  }

  async listInterviewSlots(city: string) {
    return demoSlots(city).filter((s) => !this.bookedSlots.has(s.id));
  }

  async bookInterview(candidateId: string, slotId: string) {
    const c = await this.getCandidate(candidateId);
    const slot = demoSlots(c.site_city).find((s) => s.id === slotId);
    if (!slot || this.bookedSlots.has(slotId)) throw new NotFound(`slot ${slotId} is not available`);
    this.bookedSlots.add(slotId);
    const booking = { booking_id: `bk-${candidateId}-${slotId}`, slot };
    this.bookings.set(booking.booking_id, booking);
    return booking;
  }

  async sendInterviewInvite(candidateId: string, bookingId: string) {
    const c = await this.getCandidate(candidateId);
    if (!this.bookings.has(bookingId)) throw new NotFound(`booking ${bookingId}`);
    this.invites.push({ candidateId, bookingId, to: c.email });
    return { sent: true as const, to: c.email };
  }

  async updateStatus(candidateId: string, status: string, reason?: string) {
    await this.getCandidate(candidateId);
    this.statuses.push({ candidateId, status, reason });
  }
}

export class MockErp implements ErpAdapter {
  async getRequisition(id: string) {
    const r = demoRequisitions.find((r) => r.id === id);
    if (!r) throw new NotFound(`requisition ${id}`);
    return r;
  }
}

export function createMockAdapters(): Adapters & { worknation: MockWorknation } {
  return { worknation: new MockWorknation(), erp: new MockErp() };
}

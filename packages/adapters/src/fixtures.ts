import type { Candidate, InterviewSlot, Requisition } from "./types.ts";

/**
 * DEMO DATA ONLY. Names, numbers, emails and addresses are invented.
 * Replace site addresses with the real ones from the ERP before any live call.
 * One candidate per demo scenario (see the guide's run sheet).
 */
export const demoCandidates: Candidate[] = [
  {
    id: "cand-happy",
    first_name: "Chiamaka",
    phone: "+2348000000001",
    email: "chiamaka.demo@example.com",
    applied_role: "customer_service_representative",
    documents_submitted: true,
    missing_documents: [],
    site_city: "Abuja",
  },
  {
    id: "cand-other-role",
    first_name: "Ibrahim",
    phone: "+2348000000002",
    email: "ibrahim.demo@example.com",
    applied_role: "other",
    documents_submitted: true,
    missing_documents: [],
    site_city: "Kaduna",
  },
  {
    id: "cand-missing-docs",
    first_name: "Blessing",
    phone: "+2348000000003",
    email: "blessing.demo@example.com",
    applied_role: "customer_service_representative",
    documents_submitted: false,
    missing_documents: ["highest_qualification_certificate", "waec_or_neco_certificate"],
    site_city: "Jos",
  },
  {
    id: "cand-transfer",
    first_name: "Tunde",
    phone: "+2348000000004",
    email: "tunde.demo@example.com",
    applied_role: "customer_service_representative",
    documents_submitted: true,
    missing_documents: [],
    site_city: "Gombe",
  },
];

const training = { duration: "a few weeks", start_time: "10am", start_date: "Monday 12 January 2027" };

export const demoRequisitions: Requisition[] = ["Abuja", "Kaduna", "Gombe", "Jos"].map((city) => ({
  id: `req-csr-${city.toLowerCase()}`,
  role_title: "Customer Service Representative",
  site: { city, address: `[demo address for the ${city} site]` },
  training,
}));

export function demoSlots(city: string): InterviewSlot[] {
  return ["2027-01-05T10:00:00+01:00", "2027-01-05T14:00:00+01:00", "2027-01-06T10:00:00+01:00"].map(
    (starts_at, i) => ({ id: `slot-${city.toLowerCase()}-${i + 1}`, starts_at, site_city: city }),
  );
}

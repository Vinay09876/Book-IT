/**
 * Business details shown on the Contact page and in the policies.
 * Values in [square brackets] are placeholders: replace them before launch. They must match
 * the Razorpay KYC details exactly. Placeholders are highlighted on the pages until filled.
 */
export const BUSINESS = {
  brand: "Book It",
  website: "bookit.vinaycode.com",
  /** Registered as an Individual on Razorpay: the owner's name exactly as on the PAN card. */
  legalName: "Vinay Srinivas Ippakayala",
  address: "813, Hari Om Niwas Building, Balaji Nagar, Narpoli, Bhiwandi, Thane, Maharashtra 421305",
  /** Courts of this city decide disputes (Terms, "Governing law"). */
  jurisdictionCity: "Thane",
  supportEmail: "support@vinaycode.com",
  supportPhone: "+91 79775 45292",
  supportHours: "10 AM to 7 PM IST, Monday to Saturday",
  /** Grievance Officer (required by India's IT Rules, 2021 and the DPDP Act, 2023). */
  grievanceOfficer: "Vinay Srinivas Ippakayala",
  grievanceEmail: "support@vinaycode.com",
  /** Shown as "Last updated" on the policies. Change it whenever a policy changes. */
  policiesUpdated: "24 December 2026",
} as const;

export const isPlaceholder = (value: string) => value.startsWith("[");

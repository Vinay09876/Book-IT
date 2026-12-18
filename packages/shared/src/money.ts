/** All money is integer paise. ₹150.00 === 15000. */
export type Paise = number;

export const rupeesToPaise = (rupees: number): Paise => Math.round(rupees * 100);

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const formatPaise = (paise: Paise): string => inr.format(paise / 100);

/** All money is integer paise. ₹150.00 === 15000. */
export type Paise = number;

export const rupeesToPaise = (rupees: number): Paise => Math.round(rupees * 100);

const whole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

/** 15000 -> "₹150", 15050 -> "₹150.50" */
export const formatPaise = (paise: Paise): string => (paise % 100 === 0 ? whole : exact).format(paise / 100);

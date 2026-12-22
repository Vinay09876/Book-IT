/**
 * Lets the page's back arrow ask the seat picker first: while seats are held, "back" means
 * "change seats", not "leave the page". The picker registers a handler while it is on screen.
 */
let handler: (() => boolean) | null = null;
export const setSeatBackHandler = (h: (() => boolean) | null) => {
  handler = h;
};
/** True if the seat picker handled "back" itself. */
export const seatBackHandled = () => handler?.() ?? false;

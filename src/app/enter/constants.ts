function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function ignoreCompetitionClose(): boolean {
  return process.env.IGNORE_COMPETITION_CLOSE?.trim().toLowerCase() === "true";
}

function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Resolve opening/closing dates from the competition row.
 * startDate → opening, endDate → closing.
 * IGNORE_COMPETITION_CLOSE forces an open window around today.
 */
export function resolveCompetitionDates(
  startDate: Date,
  endDate: Date,
): { openingDate: Date; closingDate: Date } {
  if (ignoreCompetitionClose()) {
    return {
      openingDate: startOfDay(addMonths(new Date(), -6)),
      closingDate: startOfDay(addMonths(new Date(), 6)),
    };
  }

  return {
    openingDate: startDate,
    closingDate: endDate,
  };
}

/** True when today is outside the competition entry window (UTC calendar dates). */
export function isCompetitionClosed(
  startDate: Date,
  endDate: Date,
  now: Date = new Date(),
): boolean {
  const { openingDate, closingDate } = resolveCompetitionDates(
    startDate,
    endDate,
  );
  const today = toUtcDateString(now);
  const opening = toUtcDateString(openingDate);
  const closing = toUtcDateString(closingDate);
  return today < opening || today > closing;
}

export function formatCompetitionOpeningDate(
  startDate: Date,
  endDate: Date,
): string {
  const { openingDate } = resolveCompetitionDates(startDate, endDate);
  return openingDate.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function getCompetitionClosedMessage(
  startDate: Date,
  endDate: Date,
): string {
  return `The competition is now closed. Next year's competition opens on ${formatCompetitionOpeningDate(startDate, endDate)}.`;
}

/** Main nav "Enter Your Book": dispatch + sessionStorage so /enter resets to step 1 + top. */
export const ENTER_MAIN_NAV_EVENT = "enter-main-nav-enter-book";
export const ENTER_MAIN_NAV_STORAGE_KEY = "maya_enter_main_nav";

/** Main nav "The Rules": `/enter?step=1` + scroll to stepper (event + storage for cross-route navigation). */
export const ENTER_MAIN_NAV_RULES_EVENT = "enter-main-nav-rules";
export const ENTER_MAIN_NAV_RULES_STORAGE_KEY = "maya_enter_main_nav_rules";

export const WIZARD_STEPS = [
  { label: "Read rules", mobileLabel: "Rules", sublabel: "of competition" },
  { label: "Enter details and", mobileLabel: "Details", sublabel: "number of books" },
  { label: "Enter card", mobileLabel: "Pay", sublabel: "and pay" },
  { label: "Print label and", mobileLabel: "Post", sublabel: "post your book/s" },
];

export const DEFAULT_SHIPPING = {
  name: "Maya Poetry Book Awards",
  street: "9 The Avenue\nThe Common",
  town: "Pontypridd",
  postcode: "CF37 4DF",
  country: "United Kingdom",
};

export const DEFAULT_PRICE_SINGLE = 40;
export const DEFAULT_PRICE_MULTIPLE = 35;

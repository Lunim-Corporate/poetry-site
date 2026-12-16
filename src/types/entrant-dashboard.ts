import type { BookStatus } from "@prisma/client";

export type EntrantDashboardShipping = {
  name: string;
  street: string;
  town: string;
  postcode: string;
  country: string;
};

export type EntrantDashboardBook = {
  id: string;
  reference: string;
  title: string;
  status: BookStatus;
  qrCodeUrl: string | null;
  prize: {
    id: string;
    name: string;
  } | null;
};

export type EntrantDashboardSubmission = {
  id: string;
  title: string;
  createdAt: string;
  competition: {
    id: string;
    name: string;
  };
  /** Assigned judge postal address for this submission, when available. */
  shipping: EntrantDashboardShipping | null;
  books: EntrantDashboardBook[];
};

export type EntrantDashboardData = {
  name: string;
  email: string;
  /** Current competition name for dashboard copy. */
  competitionName: string;
  submissions: EntrantDashboardSubmission[];
};

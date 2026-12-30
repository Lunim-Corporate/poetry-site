import type { SubJudgeDashboardData } from "@/types/subjudge-dashboard";

export type AdminMainJudgeView = {
  name: string;
  email: string;
};

export type AdminFilterJudgeView = {
  userId: string;
  name: string;
  assignmentOrder: number | null;
  data: SubJudgeDashboardData;
};

export type AdminDashboardViews = {
  mainJudge: AdminMainJudgeView | null;
  filterJudges: AdminFilterJudgeView[];
};

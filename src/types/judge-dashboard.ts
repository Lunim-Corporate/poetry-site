export type SubJudgeSubmissionStatus = "pending" | "selected" | "posted";

export type JudgeSubJudgeSubmission = {
  id: string;
  name: string;
  status: SubJudgeSubmissionStatus;
};

export type JudgeDashboardData = {
  subJudges: JudgeSubJudgeSubmission[];
};

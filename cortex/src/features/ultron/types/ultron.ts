// Research depth tiers — control subtopic/source breadth
export type Depth = "overview" | "standard" | "deep";

// Lifecycle of an expertise profile
export type ProfileStatus = "pending" | "researching" | "ready" | "failed";

// Lifecycle of a background research job
export type JobStatus = "queued" | "running" | "completed" | "failed";

// Pipeline stage a running job is currently in
export type JobStage = "planning" | "researching" | "curriculum" | "done";

// Severity of one job progress-log entry
export type EventLevel = "info" | "warning" | "error";


// Request body to create a new expertise profile. No duration — research
// runs until it finishes or is stopped.
export type ProfileCreateRequest = {
    subject: string;
    goal: string;
    depth: Depth;
    // Answers to the clarifying questions, as plain text
    context?: string;
    // Pause after planning so the plan can be reviewed first
    reviewPlan?: boolean;
};


// One expertise profile as shown in the library
export type ProfileSummary = {
    id: string;
    subject: string;
    goal: string;
    depth: Depth;
    status: ProfileStatus;
    createdAt: string;
    completedAt: string | null;
    sourceCount: number;
    subtopicCount: number;
    // Planned subtopics not yet researched — > 0 means the profile can be
    // resumed to finish them
    pendingSubtopicCount: number;
    // Re-research every N days for new sources (0 = never)
    refreshDays: number;
    lastRefreshedAt: string | null;
};


// A single expertise profile with its job reference
export type ProfileDetail = ProfileSummary & {
    jobId: string;
    hasCurriculum: boolean;
};


// One entry in a job's progress/error log
export type JobEvent = {
    at: string;
    level: EventLevel;
    message: string;
};


// Current status of a background research job
export type JobStatusResponse = {
    id: string;
    profileId: string;
    status: JobStatus;
    stage: JobStage;
    progressPercent: number;
    sourceCount: number;
    subtopicsTotal: number;
    subtopicsCompleted: number;
    startedAt: string | null;
    deadlineAt: string | null;
    finishedAt: string | null;
    error: string | null;
    // True once a stop has been requested but the job hasn't wound down yet
    cancelRequested: boolean;
    // Planning done; the plan is waiting for approval
    awaitingReview: boolean;
    kind: "research" | "resume" | "refresh";
    events: JobEvent[];
};


// One ingested web source, with reliability metadata
// Lifecycle of one planned subtopic within a profile's research
export type SubtopicStatus =
    | "pending"
    | "searching"
    | "summarizing"
    | "done"
    | "failed";


// One researched subtopic: its cited write-up ([n] = source number) and
// the sources gathered for it
export type SubtopicResult = {
    id: string;
    ordinal: number;
    title: string;
    status: SubtopicStatus;
    finding: string | null;
    sourceIds: string[];
    searchQueries: string[];
    // The write-up before the latest refresh changed it
    previousFinding: string | null;
    refreshedAt: string | null;
};


export type SourceMeta = {
    id: string;
    // Per-profile citation number — what [n] in the curriculum refers to
    number: number | null;
    subtopicId: string | null;
    title: string;
    url: string;
    domain: string;
    fetchedAt: string;
    relevanceScore: number | null;
    // Added by the most recent refresh
    isNew: boolean;
};


// Request body for asking a profile a question
export type QuestionRequest = {
    question: string;
};


// One citation backing part of an answer
export type Citation = {
    sourceId: string;
    title: string;
    url: string;
    snippet: string;
};


// A retrieval-grounded answer with citations
export type AnswerResponse = {
    answer: string;
    citations: Citation[];
};


// One module of a generated curriculum
export type QuizItem = {
    question: string;
    answer: string;
};


export type GlossaryEntry = {
    term: string;
    definition: string;
};


export type CurriculumModule = {
    title: string;
    objective: string;
    summary: string;
    keyPoints: string[];
    sourceIds: string[];
    quiz: QuizItem[];
};


// The complete generated curriculum for a profile
export type CurriculumResponse = {
    profileId: string;
    generatedAt: string;
    modules: CurriculumModule[];
    glossary: GlossaryEntry[];
};



// A clarifying question asked before research starts
export type ClarifyQuestion = {
    question: string;
    options: string[];
};


// One subtopic in a plan being approved — existing ones keep their id
export type PlanSubtopic = {
    id?: string;
    title: string;
    searchQueries: string[];
};

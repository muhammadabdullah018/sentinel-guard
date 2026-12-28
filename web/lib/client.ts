export type Problem = { title: string; message: string; wait?: number; status?: number };

const TITLES: Record<number, string> = {
  400: "The request was not readable",
  401: "You are signed out",
  403: "This request was refused",
  404: "This was not found",
  409: "This cannot be done right now",
  413: "The message is too large",
  415: "This kind of content is not accepted",
  422: "Something in the form needs a change",
  429: "Too many attempts",
  500: "The server had a problem",
  503: "The service is not available",
};

/** Where the number alone would say too little. */
const CODES: Record<string, string> = {
  analysis_unavailable: "This message was not analysed",
  mailbox_unavailable: "The mailbox could not be opened",
  no_test_mails: "There are no test mails",
  rate_limited: "Too many scans",
};

export class RequestFailed extends Error {
  problem: Problem;
  constructor(problem: Problem) {
    super(problem.message);
    this.problem = problem;
  }
}

export const problemOf = (error: unknown): Problem =>
  error instanceof RequestFailed ? error.problem : { title: "The dashboard could not finish that", message: "Reload the page and check before you try again." };

/** Calls the dashboard's own server. Failures always say what happened and what to do. */
export async function request(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }) {
  let answer: Response;
  try {
    answer = await fetch(`/api/${path}`, {
      method: init?.method ?? "GET",
      signal: init?.signal,
      ...(init?.body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new RequestFailed({ title: "No connection", message: "The dashboard cannot reach its server. Check that it is running, then try again." });
  }
  if (answer.ok) return answer;
  const body = await answer.json().catch(() => ({}));
  const wait = Number(answer.headers.get("retry-after")) || undefined;
  const message = typeof body.message === "string" ? body.message : "Try again in a moment.";
  throw new RequestFailed({
    title: CODES[body.error_code] ?? TITLES[answer.status] ?? TITLES[500],
    message: wait ? `${message} Wait ${wait} seconds.` : message,
    wait,
    status: answer.status,
  });
}

export const load = async <T,>(path: string, init?: Parameters<typeof request>[1]) => (await request(path, init)).json() as Promise<T>;

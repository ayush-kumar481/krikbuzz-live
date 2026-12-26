
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Brain,
  ChevronRight,
  CircleHelp,
  LogIn,
  LogOut,
  MessageCircle,
  Send,
  Shield,
  Target,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:4001";
const MATCH_ID = "demo";

type User = {
  id: string;
  name: string;
  email: string;
  role: "fan" | "admin";
};

type Match = {
  id: string;
  teamA: string;
  teamB: string;
  status: string;
  currentInnings: number;
  oversLimit: number;
  score: {
    runs: number;
    wickets: number;
    overs: string;
    legalBalls: number;
    runRate: number;
  };
};

type Ball = {
  id?: string;
  seq: number;
  innings: number;
  over_number: number;
  delivery_number: number;
  batter?: string;
  bowler?: string;
  batter_runs: number;
  extra_runs: number;
  total_runs: number;
  extras_type?: string | null;
  is_legal: boolean;
  is_wicket: boolean;
  wicket_type?: string | null;
  overNumber?: number;
  deliveryNumber?: number;
};

function normalizeBall(raw: any): Ball {
  return {
    id: raw.id,
    seq: Number(raw.seq),
    innings: Number(raw.innings),

    over_number: Number(raw.over_number ?? raw.overNumber),
    delivery_number: Number(raw.delivery_number ?? raw.deliveryNumber),

    batter: raw.batter,
    bowler: raw.bowler,

    batter_runs: Number(raw.batter_runs ?? raw.batterRuns ?? 0),
    extra_runs: Number(raw.extra_runs ?? raw.extraRuns ?? 0),
    total_runs: Number(raw.total_runs ?? raw.totalRuns ?? 0),

    extras_type: raw.extras_type ?? raw.extrasType ?? null,
    is_legal: raw.is_legal ?? raw.isLegal ?? true,
    is_wicket: raw.is_wicket ?? raw.isWicket ?? false,
    wicket_type: raw.wicket_type ?? raw.wicketType ?? null,
  };
}

type ChatMessage = {
  id?: string;
  user_id?: string;
  name?: string;
  text: string;
  created_at?: string;
};

type LeaderboardEntry = {
  rank: number;
  name: string;
  points: number;
  exact_hits: number;
  adjacent_hits: number;
};

async function api<T>(
  path: string,
  token?: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }

  return data as T;
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem("krikbuzz_token") || "");
  const [user, setUser] = useState<User | null>(() => {
    const saved = sessionStorage.getItem("krikbuzz_user");
    return saved ? JSON.parse(saved) : null;
  });

  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");

  const [match, setMatch] = useState<Match | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [connected, setConnected] = useState(false);

  const [bucket, setBucket] = useState("6-10");
  const [predictionMessage, setPredictionMessage] = useState("");
  const [chatText, setChatText] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("live");

  const [simulatorStatus, setSimulatorStatus] = useState<
    "running" | "paused" | "unknown"
  >("unknown");

  const [adminLoading, setAdminLoading] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");
  const [adminError, setAdminError] = useState("");

  const logout = useCallback(() => {
    localStorage.removeItem("krikbuzz_token");
    localStorage.removeItem("krikbuzz_user");
    setToken("");
    setUser(null);
    setConnected(false);
    setChat([]);
  }, []);

  const [commentaries, setCommentaries] = useState<Record<number, string>>({});

  useEffect(() => {
    if (activeTab === "admin" && user?.role === "admin" && token) {
      void refreshSimulatorStatus();
    }
  }, [activeTab, token, user?.role]);

  async function refreshSimulatorStatus() {
    if (!token || user?.role !== "admin") return;

    try {
      const result = await api<{
        matchId: string;
        status: "running" | "paused";
        isRunning: boolean;
      }>("/api/admin/matches/demo/status", token);

      setSimulatorStatus(result.status);
    } catch (error) {
      setSimulatorStatus("unknown");
      console.error("Failed to fetch simulator status:", error);
    }
  }

  async function handleAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const path = authMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
      const body =
        authMode === "signup"
          ? { name: authName, email: authEmail, password: authPassword }
          : { email: authEmail, password: authPassword };

      const result = await api<{ token: string; user: User }>(path, undefined, {
        method: "POST",
        body: JSON.stringify(body),
      });

      localStorage.setItem("krikbuzz_token", result.token);
      localStorage.setItem("krikbuzz_user", JSON.stringify(result.user));
      setToken(result.token);
      setUser(result.user);
      setAuthPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulatorAction(
    action: "start" | "pause" | "resume" | "simulate",
  ) {
    if (!token || user?.role !== "admin") return;

    setAdminLoading(true);
    setAdminMessage("");
    await refreshSimulatorStatus();
    setAdminError("");

    try {
      const result = await api<{
        message: string;
        matchId: string;
      }>(`/api/admin/matches/demo/${action}`, token, {
        method: "POST",
      });

      setAdminMessage(result.message);

      if (action === "start" || action === "resume") {
        setSimulatorStatus("running");
      } else if (action === "pause") {
        setSimulatorStatus("paused");
      }
    } catch (error) {
      setAdminError(
        error instanceof Error ? error.message : "Admin action failed",
      );
    } finally {
      setAdminLoading(false);
    }
  }

  const loadMatch = useCallback(async () => {
    try {
      const result = await api<{ matches: Match[] }>("/api/matches");
      setMatch(result.matches.find((item) => item.id === MATCH_ID) || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load match");
    }
  }, []);

  const loadLeaderboard = useCallback(async () => {
    if (!token) return;
    try {
      const result = await api<{ leaderboard: LeaderboardEntry[] }>(
        `/api/matches/${MATCH_ID}/leaderboard`,
        token,
      );
      setLeaderboard(result.leaderboard || []);
    } catch {
      // Keep the existing leaderboard visible if a refresh fails.
    }
  }, [token]);

  const loadChat = useCallback(async () => {
    if (!token) return;
    try {
      const result = await api<{ messages: ChatMessage[] }>(
        `/api/matches/${MATCH_ID}/chat`,
        token,
      );
      setChat(result.messages || []);
    } catch {
      // Chat can still receive new WebSocket messages.
    }
  }, [token]);

  useEffect(() => {
    void loadMatch();

    const interval = window.setInterval(() => {
      void loadMatch();
    }, 5000);

    return () => window.clearInterval(interval);
  }, [loadMatch]);

  useEffect(() => {
    if (activeTab === "admin" && user?.role === "admin" && token) {
      void refreshSimulatorStatus();
    }
  }, [activeTab, token, user?.role]);

  useEffect(() => {
    if (!token) return;

    let socket: WebSocket | null = null;
    let cancelled = false;

    async function connectLiveFeed() {
      try {
        const result = await api<{ balls: Ball[] }>(
          `/api/matches/${MATCH_ID}/balls?since=0`,
        );
        if (cancelled) return;

        setBalls((result.balls || []).map(normalizeBall));
        const latestSeq = result.balls?.length
          ? Math.max(...result.balls.map((ball) => Number(ball.seq)))
          : 0;

        const wsUrl = API.replace(/^http/, "ws");
        socket = new WebSocket(
          `${wsUrl}/ws?matchId=${MATCH_ID}&since=${latestSeq}&token=${encodeURIComponent(token)}`,
        );

        socket.onopen = () => setConnected(true);
        socket.onclose = () => setConnected(false);
        socket.onerror = () => setConnected(false);

        socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);


            if (message.type === "ball") {
              // Support both { type: "ball", ball: {...} }
              // and { type: "ball", seq: ..., ... }
              const incoming = normalizeBall(
                message.ball ?? message.data ?? message
              );

              // Ignore malformed messages instead of crashing React.
              if (
                !incoming ||
                !Number.isFinite(Number(incoming.seq))
              ) {
                console.warn("[WEBSOCKET] Invalid ball message:", message);
                return;
              }

              setBalls((previous) => {
                const alreadyExists = previous.some(
                  (ball) => ball && Number(ball.seq) === Number(incoming.seq)
                );

                if (alreadyExists) return previous;

                return [...previous, incoming]
                  .filter(Boolean)
                  .slice(-60);
              });

              void loadMatch();
            }

            if (message.type === "commentary") {
              const seq = Number(message.seq);
              const text = message.text;

              if (!Number.isSafeInteger(seq) || typeof text !== "string" || !text.trim()) {
                console.warn("[WEBSOCKET] Invalid commentary:", message);
                return;
              }

              setCommentaries((previous) => ({
                ...previous,
                [seq]: text,
              }));
            }

            if (message.type === "chat") {
              const incoming = message.message as ChatMessage;
              setChat((previous) => {
                if (incoming.id && previous.some((item) => item.id === incoming.id)) {
                  return previous;
                }
                return [...previous, incoming].slice(-50);
              });
            }
          } catch {
            // Ignore malformed WebSocket messages.
          }
        };
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not connect to live feed");
      }
    }

    void connectLiveFeed();
    void loadChat();
    void loadLeaderboard();

    return () => {
      cancelled = true;
      socket?.close();
      setConnected(false);
    };
  }, [token, loadChat, loadLeaderboard, loadMatch]);

  async function submitPrediction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!match) return;

    setPredictionMessage("");
    try {
      const nextOver = Math.ceil(match.score.legalBalls / 6);
      await api(`/api/matches/${MATCH_ID}/predictions`, token, {
        method: "POST",
        body: JSON.stringify({
          innings: match.currentInnings,
          over: nextOver,
          bucket,
        }),
      });
      setPredictionMessage(`Prediction submitted for over ${nextOver + 1}!`);
      void loadLeaderboard();
    } catch (err) {
      setPredictionMessage(err instanceof Error ? err.message : "Prediction failed");
    }
  }

  async function sendChat(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatText.trim()) return;

    try {
      const result = await api<{ message: ChatMessage }>(
        `/api/matches/${MATCH_ID}/chat`,
        token,
        {
          method: "POST",
          body: JSON.stringify({ text: chatText }),
        },
      );

      setChat((previous) => {
        const incoming = result.message;
        if (incoming?.id && previous.some((item) => item.id === incoming.id)) {
          return previous;
        }
        return [...previous, incoming].slice(-50);
      });
      setChatText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send message");
    }
  }

  async function askMatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim()) return;

    setAnswer("");
    try {
      const result = await api<{ answer: string }>(
        `/api/matches/${MATCH_ID}/ask`,
        undefined,
        {
          method: "POST",
          body: JSON.stringify({ question }),
        },
      );
      setAnswer(result.answer);
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : "Could not answer that question");
    }
  }

  if (!token || !user) {
    return (
      <main className="min-h-screen bg-[#080d18] px-4 py-10 text-slate-100 flex items-center justify-center">
        <div className="w-full max-w-md">
          <Brand />
          <div className="mt-8 rounded-2xl border border-slate-800 bg-[#111a2a] p-6 shadow-2xl">
            <h1 className="text-2xl font-bold">
              {authMode === "login" ? "Welcome back" : "Join the action"}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              Sign in to make predictions and join the live conversation.
            </p>

            <form onSubmit={handleAuth} className="mt-6 space-y-4">
              {authMode === "signup" && (
                <Field label="Your name">
                  <input
                    className="field"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Your name"
                    required
                  />
                </Field>
              )}
              <Field label="Email address">
                <input
                  className="field"
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </Field>
              <Field label="Password">
                <input
                  className="field"
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  minLength={8}
                  required
                />
              </Field>
              {error && <ErrorMessage>{error}</ErrorMessage>}
              <button className="primary-button w-full" disabled={loading}>
                {loading ? "Please wait..." : authMode === "login" ? "Sign in" : "Create account"}
                <LogIn size={17} />
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-slate-400">
              {authMode === "login" ? "New to Krikbuzz? " : "Already have an account? "}
              <button
                className="font-semibold text-emerald-400 hover:text-emerald-300"
                onClick={() => {
                  setAuthMode(authMode === "login" ? "signup" : "login");
                  setError("");
                }}
              >
                {authMode === "login" ? "Create account" : "Sign in"}
              </button>
            </p>
          </div>
          <p className="mt-5 text-center text-xs text-slate-600">
            KRikbuzz Live · Built for fans, powered by data
          </p>
        </div>
      </main>
    );
  }

  const latestBalls = [...balls]
    .filter((ball) => Number(ball.innings) === match?.currentInnings)
    .slice(-12)
    .reverse();

  const currentPlayers = latestBalls[0];

  const battingTeam =
    match?.currentInnings === 1 ? match.teamA : match?.teamB;

  const bowlingTeam =
    match?.currentInnings === 1 ? match.teamB : match?.teamA;

  function getLegalBallNumber(ball: Ball): number {
    return balls.filter((candidate) => {
      return (
        Number(candidate.innings) === Number(ball.innings) &&
        Number(candidate.over_number) === Number(ball.over_number) &&
        Number(candidate.seq) <= Number(ball.seq) &&
        candidate.is_legal === true
      );
    }).length;
  }

  const nextOver = match ? Math.ceil(match.score.legalBalls / 6) : 0;

  return (
    <main className="min-h-screen bg-[#080d18] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#080d18]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <Brand />
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
              {connected ? <Wifi size={15} className="text-emerald-400" /> : <WifiOff size={15} />}
              {connected ? "Live connection" : "Connecting"}
            </div>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold">{user.name}</p>
              <p className="text-xs text-slate-500">{user.role}</p>
            </div>
            <button
              onClick={logout}
              aria-label="Sign out"
              className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-emerald-400">
              The match centre
            </p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">
              Every ball. Every moment.
            </h1>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-400">
            <span className="live-dot" />
            LIVE MATCH
          </div>
        </div>

        {error && (
          <div className="mb-4">
            <ErrorMessage>{error}</ErrorMessage>
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#142438] to-[#101827] shadow-xl">
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
            <span className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Demo match · T20
            </span>
            <span className="text-xs text-slate-400">
              {match ? `Innings ${match.currentInnings}` : "Loading match..."}
            </span>
          </div>

          {match ? (
            <div className="grid gap-6 p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:p-8">
              <Team name={match.teamA} code="IND" />
              <div className="text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                  {match.status}
                </p>
                <div className="my-2 text-5xl font-black tracking-tight tabular-nums sm:text-6xl">
                  {match.score.runs}
                  <span className="text-slate-500">/</span>
                  {match.score.wickets}
                </div>
                <p className="text-sm text-slate-300">
                  {match.score.overs} <span className="text-slate-500">/ {match.oversLimit} overs</span>
                </p>
              </div>
              <Team name={match.teamB} code="AUS" align="right" />
            </div>
          ) : (
            <div className="p-10 text-center text-slate-400">Loading match information...</div>
          )}

          {match && (
            <div className="grid grid-cols-3 border-t border-white/10 bg-black/10">
              <Stat label="Run rate" value={match.score.runRate.toFixed(2)} />
              <Stat label="Legal balls" value={`${match.score.legalBalls}`} />
              <Stat label="Overs left" value={`${Math.max(0, match.oversLimit * 6 - match.score.legalBalls)}`} />
            </div>
          )}
        </section>

        <nav className="mt-6 flex gap-2 overflow-x-auto border-b border-slate-800 pb-2">
          {[
            ["live", "Live feed", Activity],
            ["predict", "Predictions", Target],
            ["leaderboard", "Leaderboard", Trophy],
            ["chat", "Fan chat", MessageCircle],
            ["ask", "Ask Match", Brain],
            ...(user?.role === "admin"
              ? [["admin", "Admin", Shield]]
              : []),
          ].map(([id, label, Icon]) => (
            <button
              key={id as string}
              onClick={() => setActiveTab(id as string)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${activeTab === id
                ? "bg-emerald-500 text-slate-950"
                : "text-slate-400 hover:bg-slate-800 hover:text-white"
                }`}
            >
              <Icon size={16} />
              {label as string}
            </button>
          ))}
        </nav>

        <section className="mt-6">
          {activeTab === "live" && (
            <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
              <Panel title="Ball-by-ball" subtitle="Latest deliveries from the live feed" icon={<Activity size={18} />}>
                {latestBalls.length ? (
                  <div className="space-y-3">
                    {latestBalls.map((ball) => (

                      <div
                        key={ball.seq}
                        className="border-b border-slate-800 pb-3 last:border-0"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black ${ball.is_wicket
                              ? "bg-red-500/15 text-red-400"
                              : ball.total_runs === 4 || ball.total_runs === 6
                                ? "bg-emerald-500/15 text-emerald-400"
                                : "bg-slate-800 text-slate-200"
                              }`}
                          >
                            {ball.is_wicket ? "W" : ball.total_runs}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">
                              Over {Number(ball.over_number ?? ball.overNumber) + 1}.
                              {getLegalBallNumber(ball) ?? ball.deliveryNumber}
                              {ball.is_wicket ? " · WICKET!" : ""}
                            </p>

                            <p className="truncate text-xs text-slate-500">
                              {ball.bowler || "Bowler"} to {ball.batter || "Batter"}
                              {ball.extras_type ? ` · ${ball.extras_type}` : ""}
                            </p>
                          </div>

                          <span className="text-xs text-slate-500">#{ball.seq}</span>
                        </div>

                        <div className="ml-[52px] mt-2">
                          {commentaries[Number(ball.seq)] ? (
                            <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3">
                              <div className="mb-1 flex items-center gap-2 text-xs font-bold text-emerald-400">
                                <Brain size={13} />
                                GEMINI AI COMMENTARY
                              </div>

                              <p className="text-sm leading-relaxed text-slate-300">
                                {commentaries[Number(ball.seq)]}
                              </p>
                            </div>
                          ) : (
                            <p className="flex items-center gap-2 text-xs text-slate-500">
                              <span className="live-dot" />
                              Generating AI commentary...
                            </p>
                          )}
                        </div>
                      </div>

                    ))}
                  </div>
                ) : (
                  <EmptyState text="Waiting for the first delivery..." />
                )}
              </Panel>

              <Panel title="Match snapshot" subtitle="Current innings overview" icon={<Activity size={18} />}>
                {match && (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                      <p className="mb-3 text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Current players
                      </p>

                      <div className="space-y-3">
                        <div>
                          <p className="text-xs text-slate-500">Batting · {battingTeam}</p>
                          <p className="font-bold text-slate-100">
                            {currentPlayers?.batter || "Waiting for batter"}
                          </p>
                        </div>

                        <div className="border-t border-slate-700 pt-3">
                          <p className="text-xs text-slate-500">Bowling · {bowlingTeam}</p>
                          <p className="font-bold text-slate-100">
                            {currentPlayers?.bowler || "Waiting for bowler"}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Panel>
            </div>
          )}

          {activeTab === "predict" && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Predict the over" subtitle="Choose the total runs you expect in the next over" icon={<Target size={18} />}>
                <p className="mb-4 text-sm text-slate-400">
                  Your prediction is locked once the over starts. Exact hit earns 10 points; adjacent bucket earns 3.
                </p>
                <form onSubmit={submitPrediction} className="space-y-4">
                  <div className="rounded-xl bg-slate-800/70 p-4">
                    <p className="text-xs text-slate-400">Next unstarted over</p>
                    <p className="mt-1 text-2xl font-black">{nextOver + 1}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {["0-5", "6-10", "11+"].map((option) => (
                      <button
                        type="button"
                        key={option}
                        onClick={() => setBucket(option)}
                        className={`rounded-xl border p-4 text-lg font-black ${bucket === option
                          ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-700 bg-slate-800/50 text-slate-300"
                          }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <button className="primary-button w-full">
                    Submit prediction <ChevronRight size={17} />
                  </button>
                </form>
                {predictionMessage && <p className="mt-4 text-sm text-emerald-300">{predictionMessage}</p>}
              </Panel>
              <Panel title="Scoring rules" subtitle="How your points are calculated" icon={<Trophy size={18} />}>
                <div className="space-y-3">
                  <StatRow label="Exact bucket" value="+10 pts" />
                  <StatRow label="Adjacent bucket" value="+3 pts" />
                  <StatRow label="Incorrect bucket" value="0 pts" />
                  <p className="pt-3 text-xs leading-5 text-slate-500">
                    Only one prediction is allowed per user per over. Predictions must be submitted before the over begins.
                  </p>
                </div>
              </Panel>
            </div>
          )}

          {activeTab === "leaderboard" && (
            <Panel title="Fan leaderboard" subtitle="Top predictors in this match" icon={<Trophy size={18} />}>
              {leaderboard.length ? (
                <div className="space-y-3">
                  {leaderboard.map((entry) => (
                    <div key={`${entry.rank}-${entry.name}`} className="flex items-center gap-3 rounded-xl bg-slate-800/50 p-3">
                      <span className="w-8 text-center text-lg font-black text-emerald-400">#{entry.rank}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{entry.name}</p>
                        <p className="text-xs text-slate-500">
                          {entry.exact_hits} exact · {entry.adjacent_hits} adjacent
                        </p>
                      </div>
                      <p className="font-black tabular-nums">{entry.points} pts</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState text="No predictions scored yet. Be the first to play!" />
              )}
            </Panel>
          )}

          {activeTab === "chat" && (
            <Panel title="Fan zone" subtitle="Chat with other fans watching the match" icon={<MessageCircle size={18} />}>
              <div className="mb-4 max-h-96 min-h-48 space-y-3 overflow-y-auto" aria-live="polite">
                {chat.length ? chat.map((message, index) => (
                  <div key={message.id || `${message.created_at}-${index}`} className="rounded-xl bg-slate-800/60 p-3">
                    <div className="flex justify-between gap-3">
                      <p className="text-sm font-bold text-emerald-300">{message.name || "Fan"}</p>
                      <p className="text-xs text-slate-500">
                        {message.created_at ? new Date(message.created_at).toLocaleTimeString() : ""}
                      </p>
                    </div>
                    <p className="mt-1 break-words text-sm text-slate-200">{message.text}</p>
                  </div>
                )) : <EmptyState text="No messages yet. Start the conversation!" />}
              </div>
              <form onSubmit={sendChat} className="flex gap-2">
                <input
                  className="field min-w-0 flex-1"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Share your thoughts..."
                  maxLength={500}
                  aria-label="Chat message"
                />
                <button className="primary-button px-4" aria-label="Send message">
                  <Send size={17} />
                </button>
              </form>
              <p className="mt-2 text-xs text-slate-500">Maximum 500 characters · Community guidelines apply</p>
            </Panel>
          )}

          {activeTab === "ask" && (
            <Panel title="Ask the Match" subtitle="Get answers based on stored match data" icon={<Brain size={18} />}>
              <div className="mb-5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <CircleHelp className="mb-2 text-emerald-400" size={20} />
                <p className="text-sm text-slate-300">
                  Ask about the score, run rate, wickets, overs, teams, last delivery, or runs in the current over.
                </p>
              </div>
              <form onSubmit={askMatch} className="flex flex-col gap-3 sm:flex-row">
                <input
                  className="field min-w-0 flex-1"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="What is the current score?"
                  maxLength={300}
                  aria-label="Ask a match question"
                />
                <button className="primary-button">
                  Ask <Send size={16} />
                </button>
              </form>
              {answer && (
                <div className="mt-5 rounded-xl border border-slate-700 bg-slate-800/60 p-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-emerald-400">Match answer</p>
                  <p className="text-sm leading-6 text-slate-200">{answer}</p>
                </div>
              )}
              <p className="mt-4 text-xs text-slate-500">
                Current version uses database-grounded question matching; LLM integration is a later step.
              </p>
            </Panel>
          )}

          {activeTab === "admin" && user?.role === "admin" && (
            <Panel
              title="Admin Dashboard"
              subtitle="Manage the live cricket simulator"
              icon={<Shield size={18} />}
            >
              {/* Live Match Overview */}
              <div className="mb-6">
                <div className="mb-4">
                  <h3 className="text-lg font-bold text-white">
                    Live Match Overview
                  </h3>
                  <p className="text-sm text-slate-400">
                    Real-time match statistics
                  </p>
                </div>

                {match ? (
                  <>
                    <div className="mb-4 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
                      <p className="text-sm text-slate-400">
                        {match.teamA} vs {match.teamB}
                      </p>

                      <p className="mt-2 text-3xl font-bold text-white">
                        {match.score.runs}/{match.score.wickets}
                      </p>

                      <p className="mt-1 text-sm text-slate-400">
                        Overs: {match.score.overs} / {match.oversLimit}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {[
                        {
                          label: "Current Innings",
                          value: match.currentInnings,
                        },
                        {
                          label: "Run Rate",
                          value: match.score.runRate.toFixed(2),
                        },
                        {
                          label: "Legal Balls",
                          value: match.score.legalBalls,
                        },
                        {
                          label: "Wickets",
                          value: match.score.wickets,
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-xl border border-slate-700 bg-slate-800/50 p-3"
                        >
                          <p className="text-xs text-slate-400">
                            {item.label}
                          </p>
                          <p className="mt-2 text-xl font-bold text-white">
                            {item.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-slate-400">
                    Loading match information...
                  </p>
                )}
              </div>
              <div className="mb-5 rounded-xl border border-slate-700 bg-slate-800/50 p-4">
                <p className="mb-2 text-sm text-slate-400">
                  Simulator Status
                </p>

                <p
                  className={`text-lg font-bold ${simulatorStatus === "running"
                    ? "text-emerald-400"
                    : simulatorStatus === "paused"
                      ? "text-amber-400"
                      : "text-slate-400"
                    }`}
                >
                  {simulatorStatus.toUpperCase()}
                </p>

                <p className="mt-2 text-xs text-slate-500">
                  Status reflects the last successful admin action.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  disabled={adminLoading}
                  onClick={() => handleSimulatorAction("start")}
                  className="primary-button"
                >
                  Start Simulator
                </button>

                <button
                  disabled={adminLoading}
                  onClick={() => handleSimulatorAction("pause")}
                  className="rounded-lg bg-amber-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50"
                >
                  Pause Simulator
                </button>

                <button
                  disabled={adminLoading}
                  onClick={() => handleSimulatorAction("resume")}
                  className="rounded-lg bg-emerald-500 px-4 py-3 font-semibold text-slate-950 disabled:opacity-50"
                >
                  Resume Simulator
                </button>

                <button
                  disabled={adminLoading}
                  onClick={() => handleSimulatorAction("simulate")}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-3 font-semibold text-white disabled:opacity-50"
                >
                  Simulate One Ball
                </button>
              </div>

              {adminLoading && (
                <p className="mt-4 text-sm text-slate-400">
                  Processing admin action...
                </p>
              )}

              {adminMessage && (
                <p className="mt-4 rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-400">
                  {adminMessage}
                </p>
              )}

              {adminError && (
                <p className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-400">
                  {adminError}
                </p>
              )}
            </Panel>
          )}
        </section>

        <footer className="mt-10 border-t border-slate-800 py-6 text-center text-xs text-slate-600">
          KRIKBUZZ LIVE · REAL-TIME CRICKET, BUILT FOR FANS
        </footer>
      </div>
    </main>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400 text-lg font-black text-slate-950">
        K
      </div>
      <div>
        <p className="text-lg font-black tracking-tight">
          KRIKBUZZ<span className="text-emerald-400"> LIVE</span>
        </p>
        <p className="text-[9px] font-bold tracking-[0.25em] text-slate-500">THE MATCH CENTRE</p>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-semibold text-slate-300">{label}</span>
      {children}
    </label>
  );
}

function Team({ name, code, align = "left" }: { name: string; code: string; align?: "left" | "right" }) {
  return (
    <div className={`flex items-center gap-3 ${align === "right" ? "sm:flex-row-reverse sm:text-right" : ""}`}>
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-sm font-black">
        {code}
      </div>
      <div>
        <p className="text-xs uppercase tracking-widest text-slate-500">Team</p>
        <p className="text-lg font-bold">{name}</p>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="p-3 text-center">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-800 pb-3 last:border-0">
      <span className="text-sm text-slate-400">{label}</span>
      <span className="font-bold tabular-nums">{value}</span>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  icon,
  children,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#111a2a] p-5">
      <div className="mb-5 flex items-start gap-3">
        <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-400">{icon}</div>
        <div>
          <h2 className="font-bold">{title}</h2>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-700 px-4 py-10 text-center text-sm text-slate-500">
      {text}
    </div>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
      {children}
    </p>
  );
}

export default App;

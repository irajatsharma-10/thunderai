/**
 * Dashboard — Workspace & Project Hub.
 * Focused on active building, project health/management, quick prompt launch,
 * and actionable starter workflows that open straight into /builder.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useEffect, useState, useRef, useMemo } from "react";
import { useAuth } from "@/hooks/use-auth";
import { listProjects, createProject, deleteProject } from "@/lib/api/projects.functions";
import {
  Zap,
  LogOut,
  Trash2,
  FolderOpen,
  ArrowUp,
  Search,
  Globe,
  Database,
  Terminal,
  Layout,
  BookOpen,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  CircleDot,
  Plus,
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Workspace — Thunder AI" },
      { name: "description", content: "Your Thunder AI projects workspace." },
      { property: "og:title", content: "Workspace — Thunder AI" },
      { property: "og:description", content: "Your Thunder AI projects workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

interface Project {
  id: string;
  title: string;
  prompt: string;
  updatedAt: string;
}

type ProjectHealth = "ready" | "dep_error" | "needs_attention" | "draft";
type HealthFilter = "all" | "ready" | "attention" | "draft";

function readProjectHealthMap(projects: Project[]): Record<string, ProjectHealth> {
  if (typeof window === "undefined") return {};
  const map: Record<string, ProjectHealth> = {};
  for (const p of projects) {
    try {
      const raw = window.localStorage.getItem(`thunder:project-health:${p.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as { status?: string };
        if (
          parsed.status === "ready" ||
          parsed.status === "dep_error" ||
          parsed.status === "needs_attention"
        ) {
          map[p.id] = parsed.status;
          continue;
        }
      }
    } catch {
      // ignore malformed storage
    }
    map[p.id] = "draft";
  }
  return map;
}

function HealthBadge({ health }: { health: ProjectHealth }) {
  if (health === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-st-volt/85 border border-st-volt-ink/15 text-st-volt-ink shrink-0">
        <CheckCircle2 className="w-3 h-3" /> Running
      </span>
    );
  }
  if (health === "dep_error") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-error/12 border border-error/30 text-error shrink-0">
        <AlertCircle className="w-3 h-3" /> Install failed
      </span>
    );
  }
  if (health === "needs_attention") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-warning/15 border border-warning/35 text-st-ink shrink-0">
        <AlertTriangle className="w-3 h-3 text-warning" /> Needs a fix
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-st-paper-2 border border-st-line text-st-ink-soft shrink-0">
      <CircleDot className="w-3 h-3" /> Draft
    </span>
  );
}

const TEMPLATES = [
  {
    id: "startup-landing",
    title: "Startup Landing Page",
    description: "Hero, feature grid, pricing & testimonials.",
    prompt: "A modern startup landing page built with React and Tailwind CSS. Include a hero section, feature grid, interactive pricing comparison, testimonials, and a newsletter sign up form. Use a deep dark theme with indigo accents, smooth transitions, and a responsive mobile navbar.",
    icon: Globe,
    badge: "React",
  },
  {
    id: "react-dashboard",
    title: "Analytics Dashboard",
    description: "Metrics, charts, search & data tables.",
    prompt: "An interactive analytics dashboard with charts and data grids. Include key metrics cards (revenue, users, conversion rate) with trend indicators, a line graph showing monthly revenue, a search-enabled table displaying recent customer orders with status badges, and a sidebar layout.",
    icon: Layout,
    badge: "React",
  },
  {
    id: "express-sqlite",
    title: "API Backend Server",
    description: "Express.js API with SQLite & REST routing.",
    prompt: "A robust Node.js backend server using Express.js and SQLite. Implement full CRUD endpoints for a 'projects' resource, request validation, automated error handling, logging middleware, and custom API explorer displaying all available routes.",
    icon: Terminal,
    badge: "Node.js",
  },
  {
    id: "developer-blog",
    title: "Personal Blog App",
    description: "Markdown blog with search & tag filters.",
    prompt: "A personal developer portfolio and blog using React and Tailwind. Feature a list of markdown-parsed articles that users can search and filter by tags, a reading progress bar, syntax-highlighted code blocks, and a contact form.",
    icon: BookOpen,
    badge: "React",
  },
];

function getProjectIcon(prompt: string, title: string) {
  const content = (prompt + " " + title).toLowerCase();
  if (content.includes("api") || content.includes("backend") || content.includes("server") || content.includes("express")) {
    return Terminal;
  }
  if (content.includes("database") || content.includes("sql") || content.includes("sqlite") || content.includes("db")) {
    return Database;
  }
  if (content.includes("dashboard") || content.includes("admin") || content.includes("analytics")) {
    return Layout;
  }
  if (content.includes("blog") || content.includes("book") || content.includes("portfolio")) {
    return BookOpen;
  }
  return Globe;
}

function getProjectTags(prompt: string, title: string): string[] {
  const content = (prompt + " " + title).toLowerCase();
  const tags: string[] = [];

  if (content.includes("next")) {
    tags.push("Next.js");
  } else if (content.includes("react") || content.includes("frontend")) {
    tags.push("React");
  }

  if (content.includes("tailwind")) {
    tags.push("Tailwind");
  }

  if (content.includes("node") || content.includes("express") || content.includes("server")) {
    tags.push("Node.js");
  }

  if (content.includes("sqlite") || content.includes("sql") || content.includes("database")) {
    tags.push("Database");
  }

  if (tags.length === 0) {
    tags.push("Web App");
  }

  return tags.slice(0, 3);
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const mins = Math.round(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB");
}

function SkeletonCard() {
  return (
    <div className="bg-st-sheet border border-st-line rounded-2xl p-5 h-44 flex flex-col justify-between shadow-workspace">
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-st-paper-2 border border-st-line rounded-lg shimmer-bg shrink-0"></div>
          <div className="h-4 rounded-sm shimmer-bg w-1/2"></div>
        </div>
        <div className="h-3 rounded-sm shimmer-bg w-full"></div>
        <div className="h-3 rounded-sm shimmer-bg w-4/5"></div>
      </div>
      <div className="border-t border-st-line pt-3 mt-auto flex items-center justify-between">
        <div className="flex gap-1.5">
          <div className="h-4 w-12 rounded-sm shimmer-bg"></div>
          <div className="h-4 w-12 rounded-sm shimmer-bg"></div>
        </div>
        <div className="h-3 rounded-sm shimmer-bg w-1/4"></div>
      </div>
    </div>
  );
}

/** Full page load so the workspace gets the browser isolation the live preview needs. */
function openBuilder(params: { id?: string; prompt?: string }) {
  const qs = new URLSearchParams();
  if (params.id) qs.set("id", params.id);
  if (params.prompt) qs.set("prompt", params.prompt);
  window.location.assign(`/builder?${qs.toString()}`);
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Dashboard() {
  const { user, logout } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [newPrompt, setNewPrompt] = useState("");
  const [creating, setCreating] = useState(false);
  const [launchingTemplateId, setLaunchingTemplateId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [healthFilter, setHealthFilter] = useState<HealthFilter>("all");
  const [sortBy, setSortBy] = useState("updated");
  const [healthMap, setHealthMap] = useState<Record<string, ProjectHealth>>({});
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const fetchProjects = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      let data;
      try {
        data = await listProjects();
      } catch (firstErr) {
        // Transient network failure (e.g. dev-server module reload): retry once.
        console.warn("listProjects failed, retrying once…", firstErr);
        await new Promise((r) => setTimeout(r, 1500));
        data = await listProjects();
      }
      setProjects(data);
    } catch (error) {
      console.error("Failed to fetch projects:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  useEffect(() => {
    if (projects.length > 0) {
      setHealthMap(readProjectHealthMap(projects));
    }
  }, [projects]);

  const launchBuild = async (promptText: string, customTitle?: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    try {
      const created = await createProject({
        data: {
          title: customTitle || trimmed.split(" ").slice(0, 6).join(" ") || "Untitled Project",
          prompt: trimmed,
        },
      });
      openBuilder({ id: created.id });
    } catch (err) {
      console.error("Failed to create project:", err);
      openBuilder({ prompt: trimmed });
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim() || creating) return;
    setCreating(true);
    await launchBuild(newPrompt);
    setCreating(false);
  };

  const handleLaunchTemplate = async (tmpl: (typeof TEMPLATES)[number]) => {
    if (launchingTemplateId || creating) return;
    setLaunchingTemplateId(tmpl.id);
    await launchBuild(tmpl.prompt, tmpl.title);
    setLaunchingTemplateId(null);
  };

  const handleDeleteProject = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (
      !confirm(
        "Are you sure you want to delete this project? Any live site deployed from it will also be removed."
      )
    )
      return;
    try {
      const result = await deleteProject({ data: { id } });
      try {
        window.localStorage.removeItem(`thunder:project-health:${id}`);
      } catch {
        // ignore storage errors
      }
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (result.vercelWarning) {
        alert(result.vercelWarning);
      }
    } catch (error) {
      console.error("Failed to delete project:", error);
      alert("Failed to delete project");
    }
  };

  const handleCardClick = (project: Project) => {
    openBuilder({ id: project.id });
  };

  const healthCounts = useMemo(() => {
    let ready = 0;
    let attention = 0;
    for (const p of projects) {
      const h = healthMap[p.id] ?? "draft";
      if (h === "ready") ready += 1;
      else if (h === "dep_error" || h === "needs_attention") attention += 1;
    }
    return { total: projects.length, ready, attention };
  }, [projects, healthMap]);

  const filteredProjects = useMemo(() => {
    const query = searchQuery.toLowerCase();
    return projects
      .filter((project) => {
        const matchesQuery =
          project.title.toLowerCase().includes(query) ||
          project.prompt.toLowerCase().includes(query);
        if (!matchesQuery) return false;
        const h = healthMap[project.id] ?? "draft";
        if (healthFilter === "ready") return h === "ready";
        if (healthFilter === "attention") return h === "dep_error" || h === "needs_attention";
        if (healthFilter === "draft") return h === "draft";
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.title.localeCompare(b.title);
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [projects, searchQuery, healthFilter, sortBy, healthMap]);

  const firstName = user?.name?.split(" ")[0] ?? "";
  const FILTERS = [
    { id: "all" as const, label: "All", count: healthCounts.total },
    { id: "ready" as const, label: "Running", count: healthCounts.ready },
    { id: "attention" as const, label: "Needs a fix", count: healthCounts.attention },
    { id: "draft" as const, label: "Drafts", count: healthCounts.total - healthCounts.ready - healthCounts.attention },
  ];

  return (
    <div className="storm-workspace min-h-screen bg-st-paper text-st-ink flex flex-col">
      <header className="h-14 border-b border-st-line bg-st-sheet/80 backdrop-blur-md sticky top-0 z-40">
        <div className="max-w-6xl mx-auto h-full px-4 md:px-8 flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-st-ink flex items-center justify-center">
              <Zap className="w-3.5 h-3.5 text-st-volt fill-st-volt" strokeWidth={2.2} />
            </div>
            <span className="text-[15px] font-semibold tracking-tight">Thunder</span>
          </Link>
          <div className="flex-1" />
          <div className="flex items-center gap-2">
            {user?.avatar ? (
              <img src={user.avatar} alt={user.name || "Profile"} referrerPolicy="no-referrer" className="w-7 h-7 rounded-full object-cover border border-st-line" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-st-volt text-st-volt-ink flex items-center justify-center text-xs font-semibold">
                {user?.name?.charAt(0).toUpperCase() || "U"}
              </div>
            )}
            <button
              id="btn-sign-out"
              onClick={logout}
              className="flex items-center gap-1.5 text-xs font-medium text-st-ink-soft hover:text-st-ink hover:bg-st-paper-2 px-2.5 h-8 rounded-lg transition-colors cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="workspace-enter flex-1 w-full">
        {/* Prompt-first hero */}
        <section className="relative overflow-hidden border-b border-st-line">
          <div aria-hidden className="st-sky absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[420px] opacity-40 pointer-events-none" />
          <div className="relative max-w-3xl mx-auto px-4 md:px-8 pt-14 pb-12 text-center">
            <p className="text-xs font-medium text-st-ink-soft mb-2">{greeting()}{firstName ? `, ${firstName}` : ""}</p>
            <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-st-ink">
              What should we <span className="font-serif italic font-normal">build</span> today?
            </h1>
            <form onSubmit={handleCreateProject} className="mt-7 text-left">
              <div className="bg-st-sheet border border-st-line focus-within:border-st-ink rounded-2xl p-3 shadow-workspace transition-colors">
                <textarea
                  ref={inputRef}
                  id="input-new-project"
                  rows={3}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Describe the app, tool or API you want…"
                  className="w-full bg-transparent text-st-ink placeholder:text-st-ink-faint px-1.5 py-1 text-[15px] outline-none resize-none overflow-y-auto overscroll-contain leading-relaxed"
                />
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-st-ink-faint pl-1.5 hidden sm:inline">Enter to build · Shift + Enter for a new line</span>
                  <button
                    id="btn-create-project"
                    type="submit"
                    disabled={!newPrompt.trim() || creating}
                    className="ml-auto w-9 h-9 rounded-full bg-st-ink text-st-paper flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed hover:brightness-125 transition cursor-pointer"
                    title="Build"
                  >
                    {creating ? <div className="w-3.5 h-3.5 border-2 border-st-paper/30 border-t-st-paper rounded-full animate-spin" /> : <ArrowUp className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </form>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {TEMPLATES.map((tmpl) => {
                const Icon = tmpl.icon;
                return (
                  <button
                    key={tmpl.id}
                    onClick={() => handleLaunchTemplate(tmpl)}
                    disabled={Boolean(launchingTemplateId) || creating}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-st-line bg-st-sheet/70 text-xs text-st-ink-soft hover:text-st-ink hover:border-st-ink transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {launchingTemplateId === tmpl.id ? <div className="w-3 h-3 border-2 border-st-ink/20 border-t-st-ink rounded-full animate-spin" /> : <Icon className="w-3.5 h-3.5" />}
                    {tmpl.title}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Projects */}
        <section className="max-w-6xl mx-auto px-4 md:px-8 py-10 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Your projects</h2>
              {!loading && projects.length > 0 && (
                <p className="text-xs text-st-ink-soft mt-0.5">{healthCounts.total} total · {healthCounts.ready} running</p>
              )}
            </div>
            {!loading && projects.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="relative flex-1 md:flex-none">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-st-ink-faint" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search"
                    className="bg-st-sheet border border-st-line focus:border-st-ink h-8 pl-8 pr-3 rounded-lg text-xs outline-none w-full md:w-56 transition-colors"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-st-sheet border border-st-line h-8 px-2.5 rounded-lg text-xs text-st-ink-soft outline-none cursor-pointer"
                >
                  <option value="updated">Last edited</option>
                  <option value="name">Name</option>
                </select>
              </div>
            )}
          </div>

          {!loading && projects.length > 0 && (
            <div className="flex items-center gap-1 border-b border-st-line">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setHealthFilter(f.id)}
                  className={`relative px-3 h-9 text-xs font-medium transition-colors cursor-pointer ${
                    healthFilter === f.id ? "text-st-ink" : "text-st-ink-faint hover:text-st-ink-soft"
                  }`}
                >
                  {f.label} <span className="ml-1 text-st-ink-faint">{f.count}</span>
                  {healthFilter === f.id && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-st-ink" />}
                </button>
              ))}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <SkeletonCard /><SkeletonCard /><SkeletonCard />
            </div>
          ) : loadError ? (
            <EmptyState icon={RefreshCw} title="Couldn't load your projects" body="Check your connection and try again.">
              <button onClick={fetchProjects} className="st-btn h-8 px-3.5 text-xs cursor-pointer"><RefreshCw className="w-3 h-3" /> Retry</button>
            </EmptyState>
          ) : projects.length === 0 ? (
            <EmptyState icon={FolderOpen} title="No projects yet" body="Describe an idea above — your first project appears here.">
              <button onClick={() => inputRef.current?.focus()} className="st-btn h-8 px-3.5 text-xs cursor-pointer"><Plus className="w-3 h-3" /> New project</button>
            </EmptyState>
          ) : filteredProjects.length === 0 ? (
            <EmptyState icon={Search} title="No matching projects" body="Try another search or filter." />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((project) => {
                const ProjectIcon = getProjectIcon(project.prompt, project.title);
                const tags = getProjectTags(project.prompt, project.title);
                const health = healthMap[project.id] ?? "draft";
                return (
                  <div
                    key={project.id}
                    id={`project-card-${project.id}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleCardClick(project)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleCardClick(project); }}
                    className="group bg-st-sheet border border-st-line hover:border-st-ink-faint rounded-2xl overflow-hidden cursor-pointer transition-all hover:-translate-y-0.5 shadow-workspace"
                  >
                    <div className="relative h-28 bg-st-paper-2 border-b border-st-line flex items-center justify-center overflow-hidden">
                      <div aria-hidden className="absolute inset-0 grid-bg opacity-60" />
                      <div className="relative w-11 h-11 rounded-xl bg-st-sheet border border-st-line flex items-center justify-center text-st-ink-soft group-hover:bg-st-volt group-hover:text-st-volt-ink transition-colors">
                        <ProjectIcon className="w-5 h-5" />
                      </div>
                      <div className="absolute top-2.5 right-2.5"><HealthBadge health={health} /></div>
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-st-ink line-clamp-1">{project.title}</h3>
                        <button
                          id={`btn-delete-${project.id}`}
                          onClick={(e) => handleDeleteProject(project.id, e)}
                          className="text-st-ink-faint hover:text-error p-1 -m-1 rounded-md transition-colors md:opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          title="Delete project"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-st-ink-soft line-clamp-2 leading-relaxed min-h-[2.5em]">{project.prompt}</p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex gap-1 overflow-hidden">
                          {tags.map((tag) => (
                            <span key={tag} className="text-[10px] font-medium text-st-ink-soft bg-st-paper-2 px-1.5 py-0.5 rounded shrink-0">{tag}</span>
                          ))}
                        </div>
                        <span className="flex items-center gap-1 text-[11px] text-st-ink-faint shrink-0">
                          <Clock className="w-3 h-3" />{relativeTime(project.updatedAt)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function EmptyState({ icon: Icon, title, body, children }: {
  icon: React.ElementType; title: string; body: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-16 px-4 border border-dashed border-st-line rounded-2xl bg-st-sheet/50">
      <div className="w-10 h-10 rounded-xl bg-st-paper-2 flex items-center justify-center mb-3">
        <Icon className="w-4.5 h-4.5 text-st-ink-soft" />
      </div>
      <p className="text-sm font-semibold text-st-ink">{title}</p>
      <p className="text-xs text-st-ink-soft mt-1 mb-4">{body}</p>
      {children}
    </div>
  );
}

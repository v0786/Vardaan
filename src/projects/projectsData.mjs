import { generateId } from '../crm/crmData.mjs';

export const PROJECT_STATUSES = ['Planning', 'Active', 'On Hold', 'Completed'];
export const TASK_STATUSES = ['Todo', 'In Progress', 'Review', 'Done'];
export const TASK_PRIORITIES = ['Low', 'Medium', 'High'];

export function createInitialProjectsState() {
  return {
    projects: [
      {
        id: 'prj-1',
        name: 'Northstar Fleet Portal',
        client: 'Northstar Logistics',
        status: 'Active',
        dueDate: '2026-12-28',
        lead: 'Rohan Kapoor',
        budget: 48000,
      },
      {
        id: 'prj-2',
        name: 'Kinetix Brand Refresh',
        client: 'Kinetix Studio',
        status: 'Completed',
        dueDate: '2026-12-02',
        lead: 'Elena Vance',
        budget: 24000,
      },
      {
        id: 'prj-3',
        name: 'Veridian Compliance Audit',
        client: 'Veridian Health',
        status: 'Planning',
        dueDate: '2027-01-20',
        lead: 'Aarav Mehta',
        budget: 72000,
      },
    ],
    tasks: [
      {
        id: 'ptask-1',
        title: 'Finalize telemetry API contract',
        projectName: 'Northstar Fleet Portal',
        assignee: 'Rohan Kapoor',
        priority: 'High',
        status: 'In Progress',
        dueDate: '2026-12-12',
      },
      {
        id: 'ptask-2',
        title: 'Design dispatch dashboard wireframes',
        projectName: 'Northstar Fleet Portal',
        assignee: 'Elena Vance',
        priority: 'Medium',
        status: 'Review',
        dueDate: '2026-12-15',
      },
      {
        id: 'ptask-3',
        title: 'Deliver final Figma design tokens',
        projectName: 'Kinetix Brand Refresh',
        assignee: 'Elena Vance',
        priority: 'Low',
        status: 'Done',
        dueDate: '2026-12-01',
      },
      {
        id: 'ptask-4',
        title: 'Draft HIPAA checklist for kickoff',
        projectName: 'Veridian Compliance Audit',
        assignee: 'Aarav Mehta',
        priority: 'High',
        status: 'Todo',
        dueDate: '2026-12-18',
      },
    ],
  };
}

export function computeProjectsMetrics(state) {
  const projects = state.projects ?? [];
  const tasks = state.tasks ?? [];
  return {
    totalProjects: projects.length,
    activeProjects: projects.filter((p) => p.status === 'Active').length,
    openTasks: tasks.filter((t) => t.status !== 'Done').length,
    doneTasks: tasks.filter((t) => t.status === 'Done').length,
  };
}

export function filterProjectTasks(
  tasks,
  { query = '', projectName = 'All', status = 'All' } = {}
) {
  const q = query.trim().toLowerCase();
  return tasks.filter((t) => {
    if (projectName !== 'All' && t.projectName !== projectName) return false;
    if (status !== 'All' && t.status !== status) return false;
    if (!q) return true;
    return [t.title, t.projectName, t.assignee, t.priority, t.status]
      .filter(Boolean)
      .some((f) => String(f).toLowerCase().includes(q));
  });
}

export function createProjectsId() {
  return generateId();
}

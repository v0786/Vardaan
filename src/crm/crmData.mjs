export const DEAL_STAGES = [
  'Lead',
  'Qualified',
  'Proposal',
  'Negotiation',
  'Won',
  'Lost',
];

export const STAGE_DEFAULT_PROBABILITY = {
  Lead: 15,
  Qualified: 35,
  Proposal: 60,
  Negotiation: 80,
  Won: 100,
  Lost: 0,
};

export const CONTACT_STATUSES = [
  'Lead',
  'Prospect',
  'Active',
  'Customer',
  'Inactive',
];

export const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '500+'];

export const ACTIVITY_TYPES = ['Call', 'Email', 'Meeting', 'Note'];

export const DEFAULT_OWNERS = [
  'Aarav Mehta',
  'Priya Nair',
  'Rohan Kapoor',
  'Elena Vance',
];

export function generateId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeHttpUrl(rawUrl) {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '';
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

export function createInitialCrmState() {
  return {
    companies: [
      {
        id: 'comp-1',
        name: 'Northstar Logistics',
        industry: 'Supply Chain',
        size: '51-200',
        website: 'https://northstarlogistics.example.com',
      },
      {
        id: 'comp-2',
        name: 'Kinetix Studio',
        industry: 'Design Agency',
        size: '11-50',
        website: 'https://kinetixstudio.example.com',
      },
      {
        id: 'comp-3',
        name: 'Veridian Health',
        industry: 'Healthcare Tech',
        size: '201-500',
        website: 'https://veridianhealth.example.com',
      },
      {
        id: 'comp-4',
        name: 'Solstice Retail',
        industry: 'E-Commerce',
        size: '11-50',
        website: 'https://solsticeretail.example.com',
      },
      {
        id: 'comp-5',
        name: 'Apex Cloudworks',
        industry: 'SaaS',
        size: '51-200',
        website: 'https://apexcloud.example.com',
      },
    ],
    contacts: [
      {
        id: 'cont-1',
        name: 'Maya Lin',
        email: 'maya.lin@northstarlogistics.example.com',
        phone: '+1 (415) 555-0142',
        role: 'VP of Operations',
        company: 'Northstar Logistics',
        status: 'Active',
        lastContacted: '2026-12-04',
      },
      {
        id: 'cont-2',
        name: 'Daniel Brooks',
        email: 'dbrooks@kinetixstudio.example.com',
        phone: '+1 (212) 555-0188',
        role: 'Managing Partner',
        company: 'Kinetix Studio',
        status: 'Customer',
        lastContacted: '2026-12-06',
      },
      {
        id: 'cont-3',
        name: 'Dr. Kavita Rao',
        email: 'k.rao@veridianhealth.example.com',
        phone: '+1 (617) 555-0119',
        role: 'Head of Procurement',
        company: 'Veridian Health',
        status: 'Prospect',
        lastContacted: '2026-11-29',
      },
      {
        id: 'cont-4',
        name: 'Lucas Fernandez',
        email: 'lucas@solsticeretail.example.com',
        phone: '+1 (310) 555-0174',
        role: 'Growth Lead',
        company: 'Solstice Retail',
        status: 'Lead',
        lastContacted: '2026-12-01',
      },
      {
        id: 'cont-5',
        name: 'Nadia Al-Mansoor',
        email: 'nadia@apexcloud.example.com',
        phone: '+1 (206) 555-0193',
        role: 'Director of Revenue',
        company: 'Apex Cloudworks',
        status: 'Active',
        lastContacted: '2026-12-05',
      },
    ],
    deals: [
      {
        id: 'deal-1',
        title: 'Fleet Analytics Rollout',
        company: 'Northstar Logistics',
        value: 48000,
        stage: 'Negotiation',
        probability: 80,
        expectedCloseDate: '2026-12-20',
        owner: 'Aarav Mehta',
      },
      {
        id: 'deal-2',
        title: 'Annual Retainer Expansion',
        company: 'Kinetix Studio',
        value: 24000,
        stage: 'Won',
        probability: 100,
        expectedCloseDate: '2026-12-02',
        owner: 'Priya Nair',
      },
      {
        id: 'deal-3',
        title: 'Patient Portal Compliance Suite',
        company: 'Veridian Health',
        value: 72000,
        stage: 'Proposal',
        probability: 60,
        expectedCloseDate: '2027-01-15',
        owner: 'Elena Vance',
      },
      {
        id: 'deal-4',
        title: 'Omnichannel Checkout Audit',
        company: 'Solstice Retail',
        value: 15500,
        stage: 'Lead',
        probability: 15,
        expectedCloseDate: '2027-01-28',
        owner: 'Rohan Kapoor',
      },
      {
        id: 'deal-5',
        title: 'RevOps Workspace Seat License',
        company: 'Apex Cloudworks',
        value: 36000,
        stage: 'Qualified',
        probability: 35,
        expectedCloseDate: '2027-01-10',
        owner: 'Aarav Mehta',
      },
      {
        id: 'deal-6',
        title: 'Q4 Brand Sprint',
        company: 'Kinetix Studio',
        value: 12000,
        stage: 'Lost',
        probability: 0,
        expectedCloseDate: '2026-11-25',
        owner: 'Priya Nair',
      },
    ],
    activities: {
      'cont-1': [
        {
          id: 'act-1',
          type: 'Call',
          note: 'Reviewed MSA redlines and SLA terms with legal.',
          date: '2026-12-04T15:30',
        },
        {
          id: 'act-2',
          type: 'Email',
          note: 'Sent updated implementation timeline and pricing sheet.',
          date: '2026-12-02T10:15',
        },
      ],
      'cont-2': [
        {
          id: 'act-3',
          type: 'Meeting',
          note: 'Signed annual retainer renewal for 12 seats.',
          date: '2026-12-06T11:00',
        },
      ],
      'cont-3': [
        {
          id: 'act-4',
          type: 'Meeting',
          note: 'Security architecture walkthrough with IT & compliance.',
          date: '2026-11-29T14:00',
        },
      ],
    },
    tasks: {
      'cont-1': [
        {
          id: 'task-1',
          title: 'Follow up on final signature for Fleet Analytics Rollout',
          dueDate: '2026-12-10',
          done: false,
        },
        {
          id: 'task-2',
          title: 'Schedule kickoff call with operations team',
          dueDate: '2026-12-14',
          done: false,
        },
      ],
      'cont-3': [
        {
          id: 'task-3',
          title: 'Send SOC 2 Type II report to procurement',
          dueDate: '2026-12-08',
          done: false,
        },
      ],
      'cont-5': [
        {
          id: 'task-4',
          title: 'Prepare custom ROI calculator for 50-seat tier',
          dueDate: '2026-12-09',
          done: true,
        },
      ],
    },
  };
}

export function formatCurrency(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(num);
}

export function computePipelineMetrics(deals) {
  let openValue = 0;
  let weightedForecast = 0;
  let wonValue = 0;
  let openCount = 0;

  for (const deal of deals) {
    const val = Number(deal.value) || 0;
    const prob = Math.min(100, Math.max(0, Number(deal.probability) || 0));
    if (deal.stage === 'Won') {
      wonValue += val;
    } else if (deal.stage !== 'Lost') {
      openValue += val;
      weightedForecast += val * (prob / 100);
      openCount += 1;
    }
  }

  return {
    openValue,
    weightedForecast: Math.round(weightedForecast),
    wonValue,
    openCount,
  };
}

export function filterContacts(contacts, { query = '', status = 'All', company = 'All' } = {}) {
  const q = query.trim().toLowerCase();
  return contacts.filter((c) => {
    if (status !== 'All' && c.status !== status) return false;
    if (company !== 'All' && c.company !== company) return false;
    if (!q) return true;
    return [c.name, c.email, c.phone, c.role, c.company, c.status]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });
}

export function filterCompanies(companies, { query = '', industry = 'All', size = 'All' } = {}) {
  const q = query.trim().toLowerCase();
  return companies.filter((c) => {
    if (industry !== 'All' && c.industry !== industry) return false;
    if (size !== 'All' && c.size !== size) return false;
    if (!q) return true;
    return [c.name, c.industry, c.size, c.website]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });
}

export function filterDeals(deals, { query = '', stage = 'All', owner = 'All' } = {}) {
  const q = query.trim().toLowerCase();
  return deals.filter((d) => {
    if (stage !== 'All' && d.stage !== stage) return false;
    if (owner !== 'All' && d.owner !== owner) return false;
    if (!q) return true;
    return [d.title, d.company, d.owner, d.stage]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q));
  });
}

const CSV_SCHEMAS = {
  contacts: [
    { key: 'name', header: 'Name' },
    { key: 'email', header: 'Email' },
    { key: 'phone', header: 'Phone' },
    { key: 'role', header: 'Role' },
    { key: 'company', header: 'Company' },
    { key: 'status', header: 'Status' },
    { key: 'lastContacted', header: 'Last Contacted' },
  ],
  companies: [
    { key: 'name', header: 'Name' },
    { key: 'industry', header: 'Industry' },
    { key: 'size', header: 'Size' },
    { key: 'website', header: 'Website' },
  ],
  deals: [
    { key: 'title', header: 'Title' },
    { key: 'company', header: 'Company' },
    { key: 'value', header: 'Value' },
    { key: 'stage', header: 'Stage' },
    { key: 'probability', header: 'Probability' },
    { key: 'expectedCloseDate', header: 'Expected Close Date' },
    { key: 'owner', header: 'Owner' },
  ],
};

function escapeCsvCell(value) {
  let str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportEntitiesToCsv(entityType, rows) {
  const schema = CSV_SCHEMAS[entityType];
  if (!schema) throw new Error(`Unknown entity type: ${entityType}`);
  const headerLine = schema.map((col) => escapeCsvCell(col.header)).join(',');
  const dataLines = rows.map((row) =>
    schema.map((col) => escapeCsvCell(row[col.key] ?? '')).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const input = String(text ?? '').replace(/^\uFEFF/, '');

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function normalizeHeader(header) {
  return String(header ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

const HEADER_ALIASES = {
  contacts: {
    name: 'name',
    fullname: 'name',
    email: 'email',
    phone: 'phone',
    phonenumber: 'phone',
    role: 'role',
    title: 'role',
    jobtitle: 'role',
    company: 'company',
    status: 'status',
    lastcontacted: 'lastContacted',
  },
  companies: {
    name: 'name',
    company: 'name',
    companyname: 'name',
    industry: 'industry',
    size: 'size',
    companysize: 'size',
    website: 'website',
    url: 'website',
  },
  deals: {
    title: 'title',
    deal: 'title',
    dealtitle: 'title',
    name: 'title',
    company: 'company',
    value: 'value',
    amount: 'value',
    stage: 'stage',
    probability: 'probability',
    expectedclosedate: 'expectedCloseDate',
    closedate: 'expectedCloseDate',
    owner: 'owner',
  },
};

export function importEntitiesFromCsv(entityType, csvText, idGenerator = generateId) {
  const aliases = HEADER_ALIASES[entityType];
  if (!aliases) throw new Error(`Unknown entity type: ${entityType}`);

  const matrix = parseCsvRows(csvText);
  if (matrix.length < 2) {
    return { records: [], skipped: 0, error: 'CSV must include a header row and at least one data row.' };
  }
  if (matrix.length > 5001) {
    return { records: [], skipped: 0, error: 'CSV exceeds maximum limit of 5,000 rows.' };
  }

  const rawHeaders = matrix[0];
  const colMap = rawHeaders.map((h) => aliases[normalizeHeader(h)] ?? null);
  const records = [];
  let skipped = 0;

  for (let r = 1; r < matrix.length; r += 1) {
    const rawRow = matrix[r];
    const obj = {};
    colMap.forEach((field, idx) => {
      if (field) {
        let val = (rawRow[idx] ?? '').trim();
        if (/^'[=+\-@\t\r]/.test(val)) {
          val = val.slice(1);
        }
        obj[field] = val;
      }
    });

    if (entityType === 'contacts') {
      if (!obj.name) {
        skipped += 1;
        continue;
      }
      records.push({
        id: idGenerator(),
        name: obj.name,
        email: obj.email || '',
        phone: obj.phone || '',
        role: obj.role || '',
        company: obj.company || '',
        status: CONTACT_STATUSES.includes(obj.status) ? obj.status : 'Lead',
        lastContacted: obj.lastContacted || new Date().toISOString().slice(0, 10),
      });
    } else if (entityType === 'companies') {
      if (!obj.name) {
        skipped += 1;
        continue;
      }
      records.push({
        id: idGenerator(),
        name: obj.name,
        industry: obj.industry || 'Other',
        size: COMPANY_SIZES.includes(obj.size) ? obj.size : '11-50',
        website: sanitizeHttpUrl(obj.website),
      });
    } else if (entityType === 'deals') {
      if (!obj.title) {
        skipped += 1;
        continue;
      }
      const stage = DEAL_STAGES.includes(obj.stage) ? obj.stage : 'Lead';
      const parsedVal = Number(String(obj.value || '0').replace(/[^0-9.-]/g, ''));
      const parsedProb = obj.probability
        ? Number(String(obj.probability).replace(/[^0-9.-]/g, ''))
        : STAGE_DEFAULT_PROBABILITY[stage];
      records.push({
        id: idGenerator(),
        title: obj.title,
        company: obj.company || '',
        value: Number.isFinite(parsedVal) && parsedVal >= 0 ? parsedVal : 0,
        stage,
        probability: Number.isFinite(parsedProb)
          ? Math.min(100, Math.max(0, Math.round(parsedProb)))
          : STAGE_DEFAULT_PROBABILITY[stage],
        expectedCloseDate: obj.expectedCloseDate || '',
        owner: obj.owner || DEFAULT_OWNERS[0],
      });
    }
  }

  return { records, skipped, error: null };
}

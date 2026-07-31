define([
  'knockout',
  'ojs/ojmodule-element-utils',
  'services/triageService'
], function (ko, ModuleElementUtils, triageService) {
  const historyKey = 'tam-buddy-issue-history';
  const legacyHistoryKey = 'tam-buddy-network-issue-history';
  const caseHistoryKey = 'o-resolve-case-history';
  const caseNumberKey = 'o-resolve-case-number-counter';
  const apiBaseUrl = (typeof window !== 'undefined' && window.__O_RESOLVE_API_BASE_URL__) || 'http://localhost:8001';

  function readIssueHistory() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const stored = window.localStorage.getItem(historyKey) || window.localStorage.getItem(legacyHistoryKey) || '[]';
      const value = JSON.parse(stored);
      return Array.isArray(value) ? normalizeIssueHistory(value) : [];
    } catch (error) {
      return [];
    }
  }

  function writeIssueHistory(items) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(historyKey, JSON.stringify(items));
      }
    } catch (error) {
      // Browser storage is optional for the MVP; the app should still work without it.
    }
  }

  function severityClassFor(severity) {
    const value = String(severity || 'Low').toLowerCase();
    if (value === 'high') return 'severity-high';
    if (value === 'medium') return 'severity-medium';
    return 'severity-low';
  }

  function inferredCaseNumber(item, index) {
    if (item.caseNumber !== undefined && item.caseNumber !== null && item.caseNumber !== '') {
      const storedNumber = Number(item.caseNumber);
      if (Number.isFinite(storedNumber)) return storedNumber;
    }

    const numericId = Number(item.id);
    if (Number.isFinite(numericId) && numericId >= 1001 && numericId < 100000) return numericId - 1001;

    return index;
  }

  function sortCasesNewestFirst(items) {
    return [...items].sort((left, right) => {
      const numberDiff = Number(right.caseNumber || 0) - Number(left.caseNumber || 0);
      if (numberDiff) return numberDiff;
      return String(right.updatedAt || right.createdAt || '').localeCompare(String(left.updatedAt || left.createdAt || ''));
    });
  }

  function syncCaseNumberCounter(items) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const nextFromItems = Math.max(-1, ...items.map((item) => Number(item.caseNumber)).filter(Number.isFinite)) + 1;
      const storedNext = Number(window.localStorage.getItem(caseNumberKey));
      const next = Number.isFinite(storedNext) ? Math.max(storedNext, nextFromItems) : nextFromItems;
      window.localStorage.setItem(caseNumberKey, String(next));
    } catch (error) {
      // Browser storage is optional for the MVP; the app should still work without it.
    }
  }

  function normalizeCaseHistory(items) {
    const normalized = items.map((item, index) => {
      const severity = item.severity || 'Low';
      return {
        ...item,
        id: item.id || 1001 + index,
        caseNumber: inferredCaseNumber(item, index),
        createdAt: item.createdAt || item.updatedAt || '',
        updatedAt: item.updatedAt || '',
        issueType: item.issueType || 'Troubleshooting',
        customer: item.customer || 'Customer',
        title: item.title || item.issueSummary || 'Untitled troubleshooting issue',
        environment: item.environment || 'Environment not set',
        severity,
        severityClass: item.severityClass || severityClassFor(severity),
        status: item.status || 'Triage updated',
        nextStep: item.nextStep || 'Review the latest intake details and generated triage plan.',
        source: item.source || '',
        destination: item.destination || '',
        protocolPort: item.protocolPort || '',
        errorMessage: item.errorMessage || '',
        businessImpact: item.businessImpact || '',
        startTime: item.startTime || '',
        recentChanges: item.recentChanges || '',
        freeText: item.freeText || '',
        evidence: item.evidence || ''
      };
    });
    syncCaseNumberCounter(normalized);
    return sortCasesNewestFirst(normalized);
  }

  function readCaseHistory(defaultItems) {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return normalizeCaseHistory(defaultItems);
      const stored = window.localStorage.getItem(caseHistoryKey);
      if (stored !== null) {
        const value = JSON.parse(stored);
        return Array.isArray(value) ? normalizeCaseHistory(value) : normalizeCaseHistory(defaultItems);
      }
    } catch (error) {
      return normalizeCaseHistory(defaultItems);
    }
    return normalizeCaseHistory(defaultItems);
  }

  function writeCaseHistory(items) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const normalized = normalizeCaseHistory(items);
        window.localStorage.setItem(caseHistoryKey, JSON.stringify(normalized));
      }
    } catch (error) {
      // Browser storage is optional for the MVP; the app should still work without it.
    }
  }

  function slugify(value) {
    return String(value || 'netassist-output')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'netassist-output';
  }

  function createDraftId() {
    return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function createCaseId(items) {
    const numericIds = items.map((item) => Number(item.id)).filter(Number.isFinite);
    return numericIds.length ? Math.max(...numericIds) + 1 : Date.now();
  }

  function createCaseNumber(items) {
    const nextFromItems = Math.max(-1, ...items.map((item) => Number(item.caseNumber)).filter(Number.isFinite)) + 1;

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedNext = Number(window.localStorage.getItem(caseNumberKey));
        const next = Number.isFinite(storedNext) ? Math.max(storedNext, nextFromItems) : nextFromItems;
        window.localStorage.setItem(caseNumberKey, String(next + 1));
        return next;
      }
    } catch (error) {
      // Browser storage is optional for the MVP; the app should still work without it.
    }

    return nextFromItems;
  }

  function sameId(left, right) {
    return String(left) === String(right);
  }

  function normalizeIssueHistory(items) {
    return items.map((item, index) => ({
      ...item,
      id: item.id || `legacy-${index}-${slugify(item.savedAt || item.issueSummary || item.customer || 'draft')}`,
      savedAt: item.savedAt || '',
      generatedTitle: item.generatedTitle || 'Triage Plan',
      generatedOutput: item.generatedOutput || ''
    }));
  }

  function formatSavedAt(value) {
    if (!value) return 'Saved earlier';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Saved earlier';
    return date.toLocaleString([], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  function textBytes(value) {
    return new TextEncoder().encode(String(value || ''));
  }

  function concatBytes(parts) {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const bytes = new Uint8Array(total);
    let offset = 0;
    parts.forEach((part) => {
      bytes.set(part, offset);
      offset += part.length;
    });
    return bytes;
  }

  function uint16(value) {
    const bytes = new Uint8Array(2);
    new DataView(bytes.buffer).setUint16(0, value, true);
    return bytes;
  }

  function uint32(value) {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value >>> 0, true);
    return bytes;
  }

  const crcTable = Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    return value >>> 0;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    bytes.forEach((byte) => {
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    });
    return (crc ^ 0xffffffff) >>> 0;
  }

  function dosTimeParts() {
    const date = new Date();
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    const day = date.getDate();
    const month = date.getMonth() + 1;
    const year = Math.max(date.getFullYear() - 1980, 0);
    return { time, date: (year << 9) | (month << 5) | day };
  }

  function createZip(files) {
    const { time, date } = dosTimeParts();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((file) => {
      const nameBytes = textBytes(file.name);
      const dataBytes = textBytes(file.content);
      const checksum = crc32(dataBytes);
      const local = concatBytes([
        uint32(0x04034b50), uint16(20), uint16(0), uint16(0), uint16(time), uint16(date),
        uint32(checksum), uint32(dataBytes.length), uint32(dataBytes.length),
        uint16(nameBytes.length), uint16(0), nameBytes, dataBytes
      ]);
      const central = concatBytes([
        uint32(0x02014b50), uint16(20), uint16(20), uint16(0), uint16(0), uint16(time), uint16(date),
        uint32(checksum), uint32(dataBytes.length), uint32(dataBytes.length),
        uint16(nameBytes.length), uint16(0), uint16(0), uint16(0), uint16(0),
        uint32(0), uint32(offset), nameBytes
      ]);
      localParts.push(local);
      centralParts.push(central);
      offset += local.length;
    });

    const central = concatBytes(centralParts);
    const end = concatBytes([
      uint32(0x06054b50), uint16(0), uint16(0), uint16(files.length), uint16(files.length),
      uint32(central.length), uint32(offset), uint16(0)
    ]);
    return concatBytes([...localParts, central, end]);
  }

  function asciiText(value) {
    return String(value || '').replace(/[^\x09\x0a\x0d\x20-\x7e]/g, '?');
  }

  function escapePdfText(value) {
    return asciiText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function wrapLines(text, width) {
    const lines = [];
    asciiText(text).split(/\r?\n/).forEach((line) => {
      if (!line.trim()) {
        lines.push('');
        return;
      }
      let current = '';
      line.split(/\s+/).forEach((word) => {
        if ((current ? `${current} ${word}` : word).length > width) {
          if (current) lines.push(current);
          current = word;
        } else {
          current = current ? `${current} ${word}` : word;
        }
      });
      if (current) lines.push(current);
    });
    return lines;
  }

  function pdfBlob(title, value) {
    const lines = wrapLines(`${title}\n\n${stripMarkdownHeadings(value)}`, 92);
    const pages = [];
    for (let index = 0; index < lines.length; index += 44) {
      pages.push(lines.slice(index, index + 44));
    }
    if (!pages.length) pages.push(['']);

    const fontId = 3 + pages.length * 2;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`
    ];

    pages.forEach((pageLines, index) => {
      const pageId = 3 + index * 2;
      const contentId = pageId + 1;
      const content = `BT\n/F1 10 Tf\n50 760 Td\n14 TL\n${pageLines.map((line) => `(${escapePdfText(line)}) Tj\nT*`).join('')}ET`;
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
      objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(pdf.length);
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.slice(1).forEach((offsetValue) => {
      pdf += `${String(offsetValue).padStart(10, '0')} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return new Blob([pdf], { type: 'application/pdf' });
  }

  function escapeXml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function docxParagraph(line) {
    const text = String(line || '');
    const heading = text.match(/^#{1,3}\s+(.+)$/);
    const bullet = text.match(/^-\s+(.+)$/);
    const numbered = text.match(/^\d+\.\s+(.+)$/);
    const runText = escapeXml((heading && heading[1]) || (bullet && bullet[1]) || (numbered && numbered[1]) || text);
    const prefix = bullet ? '<w:r><w:t>- </w:t></w:r>' : numbered ? '<w:r><w:t>1. </w:t></w:r>' : '';
    const bold = heading ? '<w:rPr><w:b/></w:rPr>' : '';
    return `<w:p>${prefix}<w:r>${bold}<w:t xml:space="preserve">${runText}</w:t></w:r></w:p>`;
  }

  function docxBlob(title, value) {
    const documentBody = String(`# ${title}\n\n${value}`).split(/\r?\n/).map(docxParagraph).join('');
    const files = [
      {
        name: '[Content_Types].xml',
        content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
      },
      {
        name: '_rels/.rels',
        content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
      },
      {
        name: 'word/document.xml',
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${documentBody}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`
      }
    ];
    return new Blob([createZip(files)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  function exportBlob(title, value, format) {
    if (format === 'docx') return { blob: docxBlob(title, value), extension: 'docx' };
    return { blob: pdfBlob(title, value), extension: 'pdf' };
  }

  function cleanSubjectPart(value) {
    return stripMarkdownHeadings(value)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
  }

  function emailSubject(title, issue) {
    const customer = cleanSubjectPart(issue && issue.customer);
    const problem = cleanSubjectPart(
      (issue && (issue.issueSummary || issue.title)) ||
      title ||
      'Troubleshooting Update'
    );
    return [customer, problem, 'O-Resolve'].filter(Boolean).join(' - ');
  }

  function stripMarkdownHeadings(value) {
    return String(value || '').replace(/^#{1,6}\s+(.+)$/gm, '$1');
  }

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatInlineMarkdown(value) {
    return escapeHtml(value)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }

  function formatOutputHtml(value) {
    const lines = String(value || '').split(/\r?\n/);
    if (!lines.some((line) => line.trim())) {
      return '<div class="generated-output-empty">Choose a generation action to create a draft.</div>';
    }

    const html = [];
    let openList = '';
    const closeList = () => {
      if (openList) html.push(`</${openList}>`);
      openList = '';
    };
    const ensureList = (type) => {
      if (openList === type) return;
      closeList();
      html.push(`<${type} class="generated-output-list generated-output-${type}">`);
      openList = type;
    };

    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        closeList();
        return;
      }

      const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        closeList();
        const tag = heading[1].length === 1 ? 'h2' : 'h3';
        html.push(`<${tag} class="generated-output-heading generated-output-heading-${heading[1].length}">${formatInlineMarkdown(heading[2])}</${tag}>`);
        return;
      }

      const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (numbered) {
        ensureList('ol');
        html.push(`<li>${formatInlineMarkdown(numbered[1])}</li>`);
        return;
      }

      const bullet = trimmed.match(/^[-*+]\s+(.+)$/);
      if (bullet) {
        ensureList('ul');
        html.push(`<li>${formatInlineMarkdown(bullet[1])}</li>`);
        return;
      }

      closeList();
      html.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
    });
    closeList();
    return `<div class="generated-output">${html.join('')}</div>`;
  }

  function stripMarkdownInline(value) {
    return String(value || '').replace(/\*\*(.+?)\*\*/g, '$1');
  }

  function formatPlainEmailBody(title, value) {
    const heading = String(title || 'Troubleshooting Update').trim();
    const rawValue = String(value || 'No generated output yet.').trim();
    const cleanValue = stripMarkdownHeadings(rawValue).trim();
    const bodyStartsWithHeading = cleanValue.toLowerCase().startsWith(heading.toLowerCase());
    const bodyLines = bodyStartsWithHeading ? rawValue.split(/\r?\n/) : [`# ${heading}`, '', ...rawValue.split(/\r?\n/)];

    const formattedLines = bodyLines.map((line) => {
      const trimmed = line.trim();
      const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
      if (headingMatch) return stripMarkdownInline(headingMatch[1]);
      return stripMarkdownInline(line);
    });

    return [
      ...formattedLines,
      '',
      'Prepared in O-Resolve.'
    ].join('\n');
  }

  function emailBody(title, value) {
    return formatPlainEmailBody(title, value);
  }

  function outlookQuery(params) {
    return Object.entries(params)
      .filter(([, value]) => String(value || '').trim())
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');
  }

  function parseRecipients(value) {
    return String(value || '')
      .split(/[;,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function caseStatusFor(issue, severity) {
    if (!String(issue.evidence || '').trim()) return 'Needs evidence';
    if (severity === 'High') return 'Investigating';
    if (String(issue.recentChanges || '').trim()) return 'Change review';
    if (String(issue.businessImpact || '').trim()) return 'Impact review';
    return 'Triage updated';
  }

  function caseNextStepFor(issue, severity) {
    if (!String(issue.evidence || '').trim()) return 'Collect evidence and save the case again.';
    if (severity === 'High') return 'Confirm owner, customer impact, and the next action for the active investigation.';
    if (String(issue.recentChanges || '').trim()) return 'Review recent changes against the last-known-good state.';
    return 'Review the generated triage plan and follow up with the customer.';
  }

  function caseRecordFromIssue(issue, existing, severity, savedAt) {
    return {
      ...existing,
      ...issue,
      issueSummary: issue.issueSummary || existing.issueSummary || existing.title || 'Untitled troubleshooting issue',
      title: issue.issueSummary || existing.title || 'Untitled troubleshooting issue',
      customer: issue.customer || existing.customer || 'Customer',
      environment: issue.environment || existing.environment || 'Environment not set',
      caseNumber: Number.isFinite(Number(existing.caseNumber)) ? Number(existing.caseNumber) : 0,
      createdAt: existing.createdAt || savedAt,
      severity,
      severityClass: severityClassFor(severity),
      status: caseStatusFor(issue, severity),
      nextStep: caseNextStepFor(issue, severity),
      updatedAt: savedAt
    };
  }

  function AppController() {
    this.activeView = ko.observable('cases');

    this.cases = ko.observableArray(readCaseHistory([
      {
        id: 1001,
        issueType: 'Connectivity / Network',
        customer: 'Acme Corp',
        title: 'Application cannot connect to database endpoint',
        environment: 'Production',
        severity: 'High',
        severityClass: 'severity-high',
        status: 'Investigating',
        source: 'Application server',
        destination: 'Database endpoint',
        protocolPort: 'TCP 1521',
        errorMessage: 'Connection timed out',
        recentChanges: 'No recent application changes confirmed',
        evidence: 'nslookup resolves correctly\nping works\ncurl/nc to TCP 1521 times out\ntraceroute stops after customer firewall',
        nextStep: 'Validate firewall policy, route table, and DB listener for TCP 1521.'
      },
      {
        id: 1002,
        issueType: 'Connectivity / Network',
        customer: 'Helios Bank',
        title: 'VPN tunnel up but private subnet unreachable',
        environment: 'Production',
        severity: 'Medium',
        severityClass: 'severity-medium',
        status: 'Waiting on network evidence',
        source: 'Branch office subnet',
        destination: 'Private cloud subnet',
        protocolPort: 'IPSec tunnel route advertisement',
        errorMessage: 'Private subnet unreachable',
        recentChanges: 'New subnet added to private route table',
        evidence: 'VPN tunnel is up\nprivate subnet route missing from branch office test\nBGP prefixes need confirmation',
        nextStep: 'Confirm advertised prefixes, DRG route table, and CPE route configuration.'
      },
      {
        id: 1003,
        issueType: 'Performance / Latency',
        customer: 'Northstar Health',
        title: 'Intermittent latency to private API endpoint',
        environment: 'Staging',
        severity: 'Medium',
        severityClass: 'severity-medium',
        status: 'Evidence collection',
        source: 'Customer API clients',
        destination: 'Private API endpoint',
        protocolPort: 'HTTPS 443 p95 latency',
        errorMessage: 'Requests intermittently exceed timeout threshold',
        recentChanges: 'New API deployment completed yesterday',
        evidence: 'p95 latency increased after deployment\nno clear packet loss yet\napplication logs show slow dependency calls',
        nextStep: 'Collect time-bounded latency and packet-loss samples from affected source.'
      },
      {
        id: 1004,
        issueType: 'Auth / Permissions',
        customer: 'Redwood Retail',
        title: 'Support portal returns 403 after role update',
        environment: 'Production',
        severity: 'Medium',
        severityClass: 'severity-medium',
        status: 'Access policy review',
        source: 'Support portal users',
        destination: 'Admin case-management portal',
        protocolPort: 'Role-gated portal access',
        errorMessage: 'HTTP 403 Forbidden',
        recentChanges: 'Role mapping updated this morning',
        evidence: 'Affected users receive 403\none admin role still works\naudit log shows policy update before failures',
        nextStep: 'Validate user group mapping, policy change history, and audit log entries.'
      }
    ]));
    this.selectedCase = ko.observable(this.cases()[0]);

    this.issue = {
      issueType: ko.observable(''),
      customer: ko.observable(''),
      environment: ko.observable(''),
      issueSummary: ko.observable(''),
      source: ko.observable(''),
      destination: ko.observable(''),
      protocolPort: ko.observable(''),
      errorMessage: ko.observable(''),
      businessImpact: ko.observable(''),
      startTime: ko.observable(''),
      recentChanges: ko.observable(''),
      freeText: ko.observable(''),
      evidence: ko.observable('')
    };
    this.issueType = this.issue.issueType;
    this.customer = this.issue.customer;
    this.environment = this.issue.environment;
    this.issueSummary = this.issue.issueSummary;
    this.source = this.issue.source;
    this.destination = this.issue.destination;
    this.protocolPort = this.issue.protocolPort;
    this.errorMessage = this.issue.errorMessage;
    this.businessImpact = this.issue.businessImpact;
    this.startTime = this.issue.startTime;
    this.recentChanges = this.issue.recentChanges;
    this.freeText = this.issue.freeText;
    this.evidence = this.issue.evidence;

    this.triageOutput = ko.observable('');
    this.triageOutputTitle = ko.observable('Triage Plan');
    this.triageOriginalOutput = ko.observable('');
    this.triageIsRedacted = ko.observable(false);
    this.triageRedactionLabel = ko.pureComputed(() => (this.triageIsRedacted() ? 'Unredact' : 'Redact'));
    this.generationStatus = ko.observable('Ready to generate');
    this.isAiGenerating = ko.observable(false);
    this.generationTarget = ko.observable('');
    this.generationMessage = ko.observable('');
    this.isGenerationFor = (target) => this.isAiGenerating() && this.generationTarget() === target;
    this.triageOutputHtml = ko.pureComputed(() => formatOutputHtml(this.triageOutput()));
    this.triageExportFormat = ko.observable('pdf');
    this.evidenceProtocolPort = ko.observable('TCP 1521');
    this.evidenceText = ko.observable('curl: connection timed out\nping works\nnslookup resolves correctly\ntraceroute stops after customer firewall');
    this.evidenceOutput = ko.observable('');
    this.evidenceOriginalOutput = ko.observable('');
    this.evidenceIsRedacted = ko.observable(false);
    this.evidenceRedactionLabel = ko.pureComputed(() => (this.evidenceIsRedacted() ? 'Unredact' : 'Redact'));
    this.evidenceOutputHtml = ko.pureComputed(() => formatOutputHtml(this.evidenceOutput()));
    this.evidenceExportFormat = ko.observable('pdf');
    this.weeklyNotes = ko.observable('Worked with Acme on database connectivity issue.\nValidated DNS and ping.\nFound TCP timeout on port 1521.\nEscalated to network team.\nCustomer impact: production app degraded.\nNext step: confirm firewall policy and route table.');
    this.weeklyTemplate = ko.observable('tam_update');
    this.weeklyOutput = ko.observable('');
    this.weeklyOriginalOutput = ko.observable('');
    this.weeklyIsRedacted = ko.observable(false);
    this.weeklyRedactionLabel = ko.pureComputed(() => (this.weeklyIsRedacted() ? 'Unredact' : 'Redact'));
    this.weeklyOutputHtml = ko.pureComputed(() => formatOutputHtml(this.weeklyOutput()));
    this.weeklyExportFormat = ko.observable('pdf');
    this.issueHistory = ko.observableArray(readIssueHistory());
    this.selectedSavedIssueIndex = ko.observable(0);
    this.editingDraftId = ko.observable('');
    this.editingCaseId = ko.observable('');
    this.draftExportFormat = ko.observable('pdf');
    this.draftOriginalOutput = ko.observable('');
    this.draftIsRedacted = ko.observable(false);
    this.draftRedactionLabel = ko.pureComputed(() => (this.draftIsRedacted() ? 'Unredact' : 'Redact'));
    this.saveStatus = ko.observable('');
    this.draftStatus = ko.observable('');
    this.mailTo = ko.observable('');
    this.intakeValidationAttempted = ko.observable(false);
    this.deleteDialogTitle = ko.observable('Delete Item');
    this.deleteDialogMessage = ko.observable('');
    this.deleteDialogDetail = ko.observable('This action cannot be undone.');
    this.deleteDialogConfirmLabel = ko.observable('Delete');
    this.pendingDeleteAction = null;
    this.quickCaptureText = ko.observable('');
    this.quickCaptureStatus = ko.observable('');
    this.formatDraftSavedAt = formatSavedAt;
    this.savedIssueCount = ko.pureComputed(() => this.issueHistory().length);
    this.savedIssueOptions = ko.pureComputed(() => this.issueHistory().map((item, index) => {
      const savedDate = formatSavedAt(item.savedAt);
      return {
        index,
        label: `${savedDate} - ${item.customer || 'Customer'} - ${item.issueSummary || 'Issue'}`
      };
    }));
    this.selectedDraft = ko.pureComputed(() => this.issueHistory()[Number(this.selectedSavedIssueIndex())] || null);
    this.selectedDraftTitle = ko.pureComputed(() => {
      const item = this.selectedDraft();
      return item ? item.generatedTitle || 'Draft Output' : 'No Draft Selected';
    });
    this.selectedDraftOutput = ko.pureComputed(() => {
      const item = this.selectedDraft();
      return item ? item.generatedOutput || triageService.generateTriage(item) : 'No saved drafts yet.';
    });
    this.selectedDraftOutputHtml = ko.pureComputed(() => formatOutputHtml(this.selectedDraftOutput()));
    this.selectedDraftMeta = ko.pureComputed(() => {
      const item = this.selectedDraft();
      if (!item) return 'No saved draft selected';
      return `${formatSavedAt(item.savedAt)} | ${item.issueType || 'Troubleshooting'} | ${item.severity || 'Severity not set'}`;
    });
    this.selectedDraftCustomer = ko.pureComputed(() => {
      const item = this.selectedDraft();
      return item ? item.customer || 'Customer' : 'No saved drafts';
    });
    this.caseSaveLabel = ko.pureComputed(() => (this.editingCaseId() ? 'Save Case' : 'Create Case'));

    this.caseCount = ko.pureComputed(() => this.cases().length);
    this.highSeverityCount = ko.pureComputed(() => this.cases().filter((item) => item.severity === 'High').length);
    this.evidenceWaitCount = ko.pureComputed(() => this.cases().filter((item) => item.status.toLowerCase().includes('evidence')).length);
    this.activeLabel = ko.pureComputed(() => {
      const labels = {
        cases: 'Cases',
        'new-case': 'Intake',
        evidence: 'Evidence',
        weekly: 'Report',
        drafts: 'Drafts',
        'bom-validation': 'BOM Validation',
        'multicloud-onboarding': 'Multicloud Onboarding'
      };
      return labels[this.activeView()] || 'Workspace';
    });
    this.selectedCustomer = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.customer : 'No case selected';
    });
    this.selectedTitle = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.title : 'Create or load a case to continue.';
    });
    this.selectedSeverity = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.severity : 'None';
    });
    this.selectedSeverityClass = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.severityClass : '';
    });
    this.selectedEnvironment = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.environment : 'No active case';
    });
    this.selectedStatus = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.status : 'No active case';
    });
    this.selectedNextStep = ko.pureComputed(() => {
      const item = this.selectedCase();
      return item ? item.nextStep : 'Create a new case or save a draft.';
    });
    this.caseDisplayNumber = (item) => {
      const number = Number(item && item.caseNumber);
      return String(Math.max(Number.isFinite(number) ? number : 0, 0)).padStart(2, '0');
    };
    this.isSelectedCase = (item) => {
      const selected = this.selectedCase();
      return selected && item && sameId(selected.id, item.id);
    };

    this.requiredIssueFields = [
      this.issue.issueType,
      this.issue.customer,
      this.issue.environment,
      this.issue.issueSummary
    ];
    this.requiredIntakeFieldIds = [
      'issueTypeInput',
      'customerInput',
      'environmentInput',
      'issueSummaryInput'
    ];
    this.hasRequiredIssueFields = () => this.requiredIssueFields.every((field) => String(field() || '').trim());
    this.isRequiredMissing = (field) => this.intakeValidationAttempted() && !String(field() || '').trim();

    this.intakeCompleteness = ko.pureComputed(() => {
      const fields = Object.values(this.currentIssue());
      const filled = fields.filter((value) => String(value || '').trim().length > 0).length;
      return Math.round((filled / fields.length) * 100);
    });

    this.triageMeta = ko.pureComputed(() => `${this.intakeCompleteness()}% intake complete`);
    this.suggestedSeverity = ko.pureComputed(() => triageService.suggestSeverity(this.currentIssue()));
    this.triageOutputMeta = ko.pureComputed(() => `${this.triageMeta()} | ${this.suggestedSeverity()} severity suggested | ${this.savedIssueCount()} saved`);
    this.showRequiredAlert = ko.pureComputed(() => this.intakeValidationAttempted() && !this.hasRequiredIssueFields());
    this.evidenceMeta = ko.pureComputed(() => {
      const lines = this.evidenceText().split('\n').filter((line) => line.trim()).length;
      return `${lines} evidence line${lines === 1 ? '' : 's'} provided`;
    });
    this.weeklyMeta = ko.pureComputed(() => {
      const words = this.weeklyNotes().trim().split(/\s+/).filter(Boolean).length;
      return `${words} note word${words === 1 ? '' : 's'} provided`;
    });

    this.getRequiredIntakeFields = () => this.requiredIntakeFieldIds
      .map((id) => (typeof document === 'undefined' ? null : document.getElementById(id)))
      .filter(Boolean);

    this.focusFirstMissingRequiredField = () => {
      const missingIndex = this.requiredIssueFields.findIndex((field) => !String(field() || '').trim());
      if (missingIndex < 0) return;
      const field = typeof document === 'undefined' ? null : document.getElementById(this.requiredIntakeFieldIds[missingIndex]);
      if (field && typeof field.focus === 'function') field.focus();
    };

    this.clearRequiredValidation = () => {
      this.intakeValidationAttempted(false);
      this.getRequiredIntakeFields().forEach((field) => {
        if ('messagesCustom' in field) field.messagesCustom = [];
      });
    };

    this.showRequiredValidation = () => {
      this.intakeValidationAttempted(true);
      this.getRequiredIntakeFields().forEach((field) => {
        if (typeof field.validate === 'function') field.validate();
        if (typeof field.showMessages === 'function') field.showMessages();
      });
      const group = typeof document === 'undefined' ? null : document.getElementById('intakeValidation');
      if (group && typeof group.showMessages === 'function') group.showMessages();
      this.focusFirstMissingRequiredField();
    };

    this.requireValidIntake = () => {
      if (this.hasRequiredIssueFields()) {
        this.intakeValidationAttempted(false);
        return true;
      }
      this.showRequiredValidation();
      this.setGeneratedOutput('Required Fields Missing', 'Required fields must be filled before generating output.');
      return false;
    };

    this.startBlankCase = () => {
      Object.values(this.issue).forEach((field) => field(''));
      this.editingDraftId('');
      this.editingCaseId('');
      this.triageOutputTitle('Triage Plan');
      this.triageOutput('');
      this.triageOriginalOutput('');
      this.triageIsRedacted(false);
      this.generationStatus('Ready to generate');
      this.saveStatus('');
      this.draftStatus('');
      this.clearRequiredValidation();
    };

    this.openIntakeView = () => {
      this.suppressNextNewCaseReset = true;
      this.activeView('new-case');
    };

    this.showCases = () => this.activeView('cases');
    this.suppressNextNewCaseReset = false;
    this.showNewCase = () => {
      this.startBlankCase();
      this.openIntakeView();
    };
    this.showEvidence = () => this.activeView('evidence');
    this.showWeekly = () => this.activeView('weekly');
    this.showDrafts = () => this.activeView('drafts');
    this.showBomValidation = () => this.activeView('bom-validation');
    this.showMulticloudOnboarding = () => this.activeView('multicloud-onboarding');
    this.getDeleteDialog = () => (typeof document === 'undefined' ? null : document.getElementById('deleteConfirmDialog'));
    this.getQuickCaptureDialog = () => (typeof document === 'undefined' ? null : document.getElementById('quickCaptureDialog'));
    this.openQuickCapture = () => {
      this.quickCaptureText('');
      this.quickCaptureStatus('');
      const dialog = this.getQuickCaptureDialog();
      if (dialog && typeof dialog.open === 'function') dialog.open();
    };
    this.closeQuickCapture = () => {
      const dialog = this.getQuickCaptureDialog();
      if (dialog && typeof dialog.close === 'function') dialog.close();
    };
    this.addQuickCaptureToIntake = () => {
      const note = String(this.quickCaptureText() || '').trim();
      if (!note) {
        this.quickCaptureStatus('Paste a customer note, email excerpt, or handoff detail first.');
        return;
      }
      const firstLine = note.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || 'Captured troubleshooting issue';
      this.startBlankCase();
      this.issue.issueSummary(firstLine.slice(0, 240));
      this.issue.freeText(note);
      this.saveStatus('Quick capture added. Complete the required fields, then generate the artifact you need.');
      this.closeQuickCapture();
      this.openIntakeView();
    };
    this.resumeSelectedCase = () => {
      if (!this.selectedCase()) {
        this.showNewCase();
        return;
      }
      this.loadSelectedCase();
    };
    this.openDeleteDialog = ({ title, message, detail, confirmLabel, onConfirm }) => {
      this.deleteDialogTitle(title || 'Delete Item');
      this.deleteDialogMessage(message || 'Delete this item?');
      this.deleteDialogDetail(detail || 'This action cannot be undone.');
      this.deleteDialogConfirmLabel(confirmLabel || 'Delete');
      this.pendingDeleteAction = onConfirm;

      const dialog = this.getDeleteDialog();
      if (dialog && typeof dialog.open === 'function') {
        dialog.open();
      } else if (this.pendingDeleteAction) {
        this.confirmPendingDelete();
      }
    };
    this.closeDeleteDialog = () => {
      const dialog = this.getDeleteDialog();
      if (dialog && typeof dialog.close === 'function') dialog.close();
    };
    this.cancelPendingDelete = () => {
      this.pendingDeleteAction = null;
      this.closeDeleteDialog();
    };
    this.confirmPendingDelete = () => {
      const action = this.pendingDeleteAction;
      this.pendingDeleteAction = null;
      this.closeDeleteDialog();
      if (typeof action === 'function') action();
    };
    this.selectCase = (item) => {
      this.selectedCase(item);
    };
    this.deleteSelectedCase = () => {
      const item = this.selectedCase();
      if (!item) return;
      this.openDeleteDialog({
        title: 'Delete Case',
        message: `Delete case #${this.caseDisplayNumber(item)} for ${item.customer || 'this customer'}?`,
        detail: 'The case will be removed from the active case list.',
        confirmLabel: 'Delete Case',
        onConfirm: () => {
          const currentIndex = this.cases().findIndex((caseItem) => sameId(caseItem.id, item.id));
          const nextItems = sortCasesNewestFirst(this.cases().filter((caseItem) => !sameId(caseItem.id, item.id)));
          this.cases(nextItems);
          this.selectedCase(nextItems[Math.min(Math.max(currentIndex, 0), nextItems.length - 1)] || null);
          if (sameId(this.editingCaseId(), item.id)) this.editingCaseId('');
          writeCaseHistory(nextItems);
        }
      });
    };
    this.loadSelectedCase = () => {
      const item = this.selectedCase();
      if (!item) return;
      this.issue.issueType(item.issueType || 'Troubleshooting');
      this.issue.customer(item.customer);
      this.issue.environment(item.environment);
      this.issue.issueSummary(item.title);
      this.issue.source(item.source || '');
      this.issue.destination(item.destination || '');
      this.issue.protocolPort(item.protocolPort || '');
      this.issue.errorMessage(item.errorMessage || '');
      this.issue.businessImpact(item.businessImpact || '');
      this.issue.startTime(item.startTime || '');
      this.issue.recentChanges(item.recentChanges || '');
      this.issue.evidence(item.evidence || '');
      this.issue.freeText(item.freeText || `${item.customer}: ${item.title}\nStatus: ${item.status}\nEvidence: ${item.evidence || 'Not provided'}\nNext step: ${item.nextStep}`);
      this.editingDraftId('');
      this.editingCaseId(item.id);
      this.clearRequiredValidation();
      this.openIntakeView();
      this.saveStatus('Case resumed. Update the intake details, then choose a generation action.');
    };

    this.moduleConfig = ko.pureComputed(() => ModuleElementUtils.createConfig({
      name: this.activeView(),
      params: {
        shell: this
      }
    }));

    this.currentIssue = () => ({
      issueType: this.issue.issueType(),
      customer: this.issue.customer(),
      environment: this.issue.environment(),
      issueSummary: this.issue.issueSummary(),
      source: this.issue.source(),
      destination: this.issue.destination(),
      protocolPort: this.issue.protocolPort(),
      errorMessage: this.issue.errorMessage(),
      businessImpact: this.issue.businessImpact(),
      startTime: this.issue.startTime(),
      recentChanges: this.issue.recentChanges(),
      freeText: this.issue.freeText(),
      evidence: this.issue.evidence()
    });

    this.setGeneratedOutput = (title, value) => {
      this.triageOutputTitle(title);
      this.triageOutput(value);
      this.triageOriginalOutput('');
      this.triageIsRedacted(false);
    };

    this.requestAiOutput = async (artifact, notes, issue, template) => {
      const response = await fetch(`${apiBaseUrl}/api/triage/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artifact,
          issue: issue || this.currentIssue(),
          notes: notes || '',
          template: template || null
        })
      });
      if (!response.ok) throw new Error('GenAI is unavailable');
      const result = await response.json();
      if (!result.output) throw new Error('GenAI returned no content');
      return result;
    };

    this.runAiGeneration = async (target, message, work) => {
      if (this.isAiGenerating()) return null;
      this.isAiGenerating(true);
      this.generationTarget(target);
      this.generationMessage(message);
      try {
        return await work();
      } finally {
        this.isAiGenerating(false);
        this.generationTarget('');
        this.generationMessage('');
      }
    };

    this.generateWithAi = async (artifact, title, fallback, notes) => {
      await this.runAiGeneration('triage', 'AI is creating the complete response…', async () => {
        this.generationStatus('Generating with Ollama…');
        try {
          const result = await this.requestAiOutput(artifact, notes);
          this.setGeneratedOutput(title, result.output);
          this.generationStatus('Generated');
        } catch (error) {
          this.setGeneratedOutput(title, fallback());
          this.generationStatus('Local template fallback (AI request unavailable)');
        }
      });
    };

    this.generateTriage = async () => {
      if (!this.requireValidIntake()) return;
      await this.generateWithAi('triage', 'Triage Plan', () => triageService.generateTriage(this.currentIssue()));
    };

    this.generateClarifyingQuestions = async () => {
      if (!this.requireValidIntake()) return;
      await this.generateWithAi('clarifying_questions', 'Clarifying Questions', () => triageService.generateClarifyingQuestions(this.currentIssue()));
    };

    this.generateEscalationSummary = async () => {
      if (!this.requireValidIntake()) return;
      await this.generateWithAi('escalation_summary', 'Escalation Summary', () => triageService.generateEscalationSummary(this.currentIssue()));
    };

    this.generateWeeklyFromIssue = async () => {
      if (!this.requireValidIntake()) return;
      await this.generateWithAi('weekly_update', 'Weekly Report Update', () => triageService.weeklyReportFromIssue(this.currentIssue()));
    };

    this.generateCustomerUpdate = async () => {
      if (!this.requireValidIntake()) return;
      await this.generateWithAi('customer_update', 'Customer Update Draft', () => triageService.generateCustomerUpdate(this.currentIssue()));
    };

    this.analyzeEvidence = async () => {
      const evidenceContext = {
        issueType: this.issue.issueType(),
        protocolPort: this.evidenceProtocolPort()
      };
      await this.runAiGeneration('evidence', 'Oracle AI is reviewing the diagnostic evidence…', async () => {
        try {
          const result = await this.requestAiOutput('evidence_summary', this.evidenceText(), evidenceContext);
          this.evidenceOutput(result.output);
          this.evidenceOriginalOutput('');
          this.evidenceIsRedacted(false);
        } catch (error) {
          this.evidenceOutput(triageService.analyzeEvidence(this.evidenceText(), evidenceContext));
          this.evidenceOriginalOutput('');
          this.evidenceIsRedacted(false);
        }
      });
    };

    this.generateWeekly = async () => {
      await this.runAiGeneration('weekly', 'Oracle AI is preparing the weekly summary…', async () => {
        try {
          const result = await this.requestAiOutput('weekly_summary', this.weeklyNotes(), null, this.weeklyTemplate());
          this.weeklyOutput(result.output);
          this.weeklyOriginalOutput('');
          this.weeklyIsRedacted(false);
        } catch (error) {
          this.weeklyOutput(triageService.weeklyReport(this.weeklyNotes()));
          this.weeklyOriginalOutput('');
          this.weeklyIsRedacted(false);
        }
      });
    };

    this.copyText = (value) => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(value || '');
      }
    };

    this.downloadText = (title, value, format) => {
      if (typeof document === 'undefined') return;
      const file = exportBlob(title, value, format);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file.blob);
      link.download = `${slugify(title)}.${file.extension}`;
      document.body.appendChild(link);
      link.click();
      URL.revokeObjectURL(link.href);
      document.body.removeChild(link);
    };

    this.emailIssueContext = (fallbackTitle, item) => {
      const selected = this.selectedCase() || {};
      const current = this.currentIssue();
      const source = item || {};
      return {
        ...selected,
        ...source,
        customer: source.customer || current.customer || selected.customer || '',
        issueSummary: source.issueSummary || source.title || current.issueSummary || selected.title || fallbackTitle,
        title: source.title || source.issueSummary || current.issueSummary || selected.title || fallbackTitle
      };
    };

    this.openOutlookDraft = (title, value, context) => {
      if (typeof window === 'undefined') return;
      const subject = emailSubject(title, this.emailIssueContext(title, context));
      const body = emailBody(title, value);
      const recipients = parseRecipients(this.mailTo()).join(';');
      const params = {
        subject,
        body
      };

      if (recipients) params.to = recipients;

      const outlookUrl = `https://outlook.office.com/mail/deeplink/compose?${outlookQuery(params)}`;
      const draftWindow = window.open(outlookUrl, '_blank');
      if (draftWindow) {
        try {
          draftWindow.opener = null;
          draftWindow.focus();
        } catch (error) {
          // The Outlook tab can still open even if the browser blocks window handle access.
        }
      }
    };

    this.applyDraftToEditor = (item) => {
      if (!item) return;
      this.issue.issueType(item.issueType || 'Troubleshooting');
      this.issue.customer(item.customer || '');
      this.issue.environment(item.environment || '');
      this.issue.issueSummary(item.issueSummary || '');
      this.issue.source(item.source || '');
      this.issue.destination(item.destination || '');
      this.issue.protocolPort(item.protocolPort || '');
      this.issue.errorMessage(item.errorMessage || '');
      this.issue.businessImpact(item.businessImpact || '');
      this.issue.startTime(item.startTime || '');
      this.issue.recentChanges(item.recentChanges || '');
      this.issue.freeText(item.freeText || '');
      this.issue.evidence(item.evidence || '');
      this.editingDraftId(item.id || '');
      this.editingCaseId('');
      this.clearRequiredValidation();
      this.setGeneratedOutput(item.generatedTitle || 'Triage Plan', item.generatedOutput || triageService.generateTriage(this.currentIssue()));
    };

    this.saveIssue = () => {
      if (!this.requireValidIntake()) return;
      const now = new Date().toISOString();
      const currentEditingId = this.editingDraftId();
      const item = {
        ...this.currentIssue(),
        id: currentEditingId || createDraftId(),
        severity: this.suggestedSeverity(),
        savedAt: now,
        generatedTitle: this.triageOutputTitle(),
        generatedOutput: this.triageOutput()
      };
      const currentItems = this.issueHistory();
      const existingIndex = currentItems.findIndex((draft) => draft.id === currentEditingId);
      const nextItems = existingIndex >= 0
        ? currentItems.map((draft) => (draft.id === currentEditingId ? item : draft))
        : [item, ...currentItems].slice(0, 10);
      this.issueHistory(nextItems);
      this.editingDraftId(item.id);
      this.selectedSavedIssueIndex(Math.max(0, nextItems.findIndex((draft) => draft.id === item.id)));
      writeIssueHistory(nextItems);
      this.saveStatus(existingIndex >= 0 ? 'Draft updated locally.' : 'Draft saved locally.');
      this.draftStatus(this.saveStatus());
    };

    this.saveCaseFromIntake = () => {
      if (!this.requireValidIntake()) return;
      const now = new Date().toISOString();
      const currentCaseId = this.editingCaseId();
      const currentItems = this.cases();
      const existingIndex = currentItems.findIndex((caseItem) => sameId(caseItem.id, currentCaseId));
      const existing = existingIndex >= 0
        ? currentItems[existingIndex]
        : { id: createCaseId(currentItems), caseNumber: createCaseNumber(currentItems), createdAt: now };
      const item = caseRecordFromIssue(this.currentIssue(), existing, this.suggestedSeverity(), now);
      const nextItems = sortCasesNewestFirst(existingIndex >= 0
        ? currentItems.map((caseItem) => (sameId(caseItem.id, item.id) ? item : caseItem))
        : [item, ...currentItems]);

      this.cases(nextItems);
      this.selectedCase(item);
      this.editingCaseId(item.id);
      writeCaseHistory(nextItems);
      this.saveStatus('');
      this.draftStatus('');
    };

    this.loadSavedIssue = () => {
      const item = this.issueHistory()[Number(this.selectedSavedIssueIndex())];
      if (!item) return;
      this.applyDraftToEditor(item);
      this.saveStatus('Draft loaded from local browser storage.');
    };

    this.selectDraft = (index) => {
      this.selectedSavedIssueIndex(index);
      this.draftOriginalOutput('');
      this.draftIsRedacted(false);
      this.draftStatus('');
    };

    this.editSelectedDraft = () => {
      const item = this.selectedDraft();
      if (!item) return;
      this.applyDraftToEditor(item);
      this.openIntakeView();
      this.saveStatus('Editing saved draft. Save Draft will update it.');
      this.draftStatus('Editing saved draft in the intake form.');
    };

    this.deleteSelectedDraft = () => {
      const item = this.selectedDraft();
      if (!item) return;
      this.openDeleteDialog({
        title: 'Delete Draft',
        message: `Delete saved draft for ${item.customer || 'this customer'}?`,
        detail: 'The saved draft will be removed from this browser.',
        confirmLabel: 'Delete Draft',
        onConfirm: () => {
          const currentIndex = Number(this.selectedSavedIssueIndex());
          const nextItems = this.issueHistory().filter((draft) => draft.id !== item.id);
          this.issueHistory(nextItems);
          writeIssueHistory(nextItems);
          this.selectedSavedIssueIndex(Math.min(currentIndex, Math.max(nextItems.length - 1, 0)));
          if (this.editingDraftId() === item.id) this.editingDraftId('');
          this.draftStatus('');
          this.saveStatus('');
        }
      });
    };

    this.updateSelectedDraft = (changes) => {
      const item = this.selectedDraft();
      if (!item) return;
      const nextItems = this.issueHistory().map((draft) => (
        draft.id === item.id ? { ...draft, ...changes, savedAt: new Date().toISOString() } : draft
      ));
      this.issueHistory(nextItems);
      writeIssueHistory(nextItems);
      this.selectedSavedIssueIndex(Math.max(0, nextItems.findIndex((draft) => draft.id === item.id)));
    };

    this.copyTriage = () => this.copyText(stripMarkdownHeadings(this.triageOutput()));
    this.copyEvidence = () => this.copyText(stripMarkdownHeadings(this.evidenceOutput()));
    this.copyWeekly = () => this.copyText(stripMarkdownHeadings(this.weeklyOutput()));
    this.copyDraft = () => this.copyText(stripMarkdownHeadings(this.selectedDraftOutput()));
    this.exportTriage = () => this.downloadText(this.triageOutputTitle(), this.triageOutput(), this.triageExportFormat());
    this.exportEvidence = () => this.downloadText('evidence-summary', this.evidenceOutput(), this.evidenceExportFormat());
    this.exportWeekly = () => this.downloadText('weekly-summary', this.weeklyOutput(), this.weeklyExportFormat());
    this.exportDraft = () => this.downloadText(this.selectedDraftTitle(), this.selectedDraftOutput(), this.draftExportFormat());
    this.emailTriage = () => this.openOutlookDraft(this.triageOutputTitle(), this.triageOutput(), this.currentIssue());
    this.emailEvidence = () => this.openOutlookDraft('Evidence Summary', this.evidenceOutput(), this.selectedCase());
    this.emailWeekly = () => this.openOutlookDraft('Weekly Summary', this.weeklyOutput(), this.selectedCase());
    this.emailDraft = () => this.openOutlookDraft(this.selectedDraftTitle(), this.selectedDraftOutput(), this.selectedDraft());
    this.redactTriageOutput = () => {
      if (this.triageIsRedacted()) {
        this.triageOutput(this.triageOriginalOutput());
        this.triageOriginalOutput('');
        this.triageIsRedacted(false);
        return;
      }
      this.triageOriginalOutput(this.triageOutput());
      this.triageOutput(triageService.redactSensitive(this.triageOutput(), this.currentIssue()));
      this.triageIsRedacted(true);
    };
    this.redactEvidenceOutput = () => {
      if (this.evidenceIsRedacted()) {
        this.evidenceOutput(this.evidenceOriginalOutput());
        this.evidenceOriginalOutput('');
        this.evidenceIsRedacted(false);
        return;
      }
      this.evidenceOriginalOutput(this.evidenceOutput());
      this.evidenceOutput(triageService.redactSensitive(this.evidenceOutput(), this.currentIssue()));
      this.evidenceIsRedacted(true);
    };
    this.redactWeeklyOutput = () => {
      if (this.weeklyIsRedacted()) {
        this.weeklyOutput(this.weeklyOriginalOutput());
        this.weeklyOriginalOutput('');
        this.weeklyIsRedacted(false);
        return;
      }
      this.weeklyOriginalOutput(this.weeklyOutput());
      this.weeklyOutput(triageService.redactSensitive(this.weeklyOutput(), this.currentIssue()));
      this.weeklyIsRedacted(true);
    };
    this.redactSelectedDraft = () => {
      const item = this.selectedDraft();
      if (!item) return;
      if (this.draftIsRedacted()) {
        this.updateSelectedDraft({ generatedOutput: this.draftOriginalOutput() });
        this.draftOriginalOutput('');
        this.draftIsRedacted(false);
        this.draftStatus('Draft restored in this browser session.');
        return;
      }
      this.draftOriginalOutput(this.selectedDraftOutput());
      const redacted = triageService.redactSensitive(this.selectedDraftOutput(), item);
      this.updateSelectedDraft({ generatedOutput: redacted });
      this.draftIsRedacted(true);
      this.draftStatus('Draft redacted. Select Unredact to restore it in this browser session.');
    };

    this.activeView.subscribe((view) => {
      if (view === 'new-case') {
        if (this.suppressNextNewCaseReset) {
          this.suppressNextNewCaseReset = false;
          return;
        }
        this.startBlankCase();
        return;
      }
      this.suppressNextNewCaseReset = false;
    });

  }

  return new AppController();
});

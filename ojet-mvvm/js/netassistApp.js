(function () {
  const service = window.OResolveTriageService;

  const cases = [
    {
      id: 1001,
      customer: 'Acme Corp',
      title: 'Application cannot connect to database endpoint',
      environment: 'Production',
      severity: 'High',
      severityClass: 'severity-high',
      status: 'Investigating',
      nextStep: 'Validate firewall policy, route table, and DB listener for TCP 1521.'
    },
    {
      id: 1002,
      customer: 'Helios Bank',
      title: 'VPN tunnel up but private subnet unreachable',
      environment: 'Production',
      severity: 'Medium',
      severityClass: 'severity-medium',
      status: 'Waiting on network evidence',
      nextStep: 'Confirm advertised prefixes, DRG route table, and CPE route configuration.'
    },
    {
      id: 1003,
      customer: 'Northstar Health',
      title: 'Intermittent latency to private API endpoint',
      environment: 'Staging',
      severity: 'Medium',
      severityClass: 'severity-medium',
      status: 'Evidence collection',
      nextStep: 'Collect time-bounded latency and packet-loss samples from affected source.'
    }
  ];

  const issueFields = [
    'customer',
    'environment',
    'issueSummary',
    'source',
    'destination',
    'protocolPort',
    'errorMessage',
    'businessImpact',
    'startTime',
    'recentChanges',
    'freeText',
    'evidence'
  ];

  const initialIssue = {
    customer: 'Acme Corp',
    environment: 'Production',
    issueSummary: 'Application cannot connect to database endpoint',
    source: 'Application server',
    destination: 'Database endpoint',
    protocolPort: 'TCP 1521',
    errorMessage: 'Connection timed out',
    businessImpact: 'Production application degraded',
    startTime: 'This morning',
    recentChanges: 'No recent application changes confirmed',
    freeText: 'Our production application cannot connect to the database endpoint.\nThe issue started this morning. DNS appears to resolve, but the application receives a timeout.\nPing works from the app server, but connection to port 1521 fails.\nNo recent application changes were made.',
    evidence: 'nslookup resolves correctly\nping works\ncurl/nc to TCP 1521 times out\ntraceroute stops after customer firewall'
  };

  const $ = (id) => document.getElementById(id);
  const state = {
    activeView: 'cases',
    selectedCase: cases[0]
  };

  function setText(id, value) {
    const node = $(id);
    if (node) node.textContent = value || '';
  }

  function setValue(id, value) {
    const node = $(id);
    if (node) node.value = value || '';
  }

  function getValue(id) {
    const node = $(id);
    return node ? node.value : '';
  }

  function showView(view) {
    state.activeView = view;
    document.querySelectorAll('.app-section').forEach((section) => {
      section.classList.toggle('active-view', section.id === `view-${view}`);
    });
    document.querySelectorAll('.nav-button').forEach((button) => {
      button.classList.toggle('active', button.dataset.view === view);
    });
    setText('activeLabel', {
      cases: 'Cases',
      newCase: 'Intake',
      evidence: 'Evidence',
      weekly: 'Report'
    }[view] || 'Workspace');
  }

  function currentIssue() {
    return issueFields.reduce((values, field) => {
      values[field] = getValue(field);
      return values;
    }, {});
  }

  function updateCompleteness() {
    const values = Object.values(currentIssue());
    const filled = values.filter((value) => value.trim().length > 0).length;
    const percent = Math.round((filled / values.length) * 100);
    setText('intakePercent', `${percent}%`);
    const bar = $('intakeBar');
    if (bar) bar.style.width = `${percent}%`;
    setText('triageMeta', `${percent}% intake complete`);
  }

  function generateTriage() {
    updateCompleteness();
    setText('triageOutput', service.generateTriage(currentIssue()));
  }

  function analyzeEvidence() {
    const evidenceText = getValue('evidenceText');
    const lines = evidenceText.split('\n').filter((line) => line.trim()).length;
    setText('evidenceMeta', `${lines} evidence line${lines === 1 ? '' : 's'} provided`);
    setText('evidenceOutput', service.analyzeEvidence(evidenceText, {
      protocolPort: getValue('evidenceProtocolPort')
    }));
  }

  function generateWeekly() {
    const notes = getValue('weeklyNotes');
    const words = notes.trim().split(/\s+/).filter(Boolean).length;
    setText('weeklyMeta', `${words} note word${words === 1 ? '' : 's'} provided`);
    setText('weeklyOutput', service.weeklyReport(notes));
  }

  function renderCases() {
    const list = $('caseList');
    if (!list) return;
    list.innerHTML = '';

    cases.forEach((item) => {
      const button = document.createElement('button');
      button.className = `case-row${state.selectedCase.id === item.id ? ' selected' : ''}`;
      button.type = 'button';
      button.innerHTML = `
        <span class="case-id">#${item.id}</span>
        <span class="case-main">
          <strong>${item.customer}</strong>
          <span>${item.title}</span>
        </span>
        <span class="status-stack">
          <span class="status-pill ${item.severityClass}">${item.severity}</span>
          <span class="status-text">${item.status}</span>
        </span>
      `;
      button.addEventListener('click', () => {
        state.selectedCase = item;
        renderCases();
        renderCaseDetail();
      });
      list.appendChild(button);
    });
  }

  function renderCaseDetail() {
    const item = state.selectedCase;
    setText('detailCustomer', item.customer);
    setText('detailTitle', item.title);
    setText('detailEnvironment', item.environment);
    setText('detailStatus', item.status);
    setText('detailNextStep', item.nextStep);
    const severity = $('detailSeverity');
    if (severity) {
      severity.textContent = item.severity;
      severity.className = `status-pill ${item.severityClass}`;
    }
  }

  function loadSelectedCase() {
    const item = state.selectedCase;
    setValue('customer', item.customer);
    setValue('environment', item.environment);
    setValue('issueSummary', item.title);
    setValue('businessImpact', item.severity === 'High' ? 'Production impact requires active tracking' : 'Impact under investigation');
    setValue('freeText', `${item.customer}: ${item.title}\nStatus: ${item.status}\nNext step: ${item.nextStep}`);
    showView('newCase');
    generateTriage();
  }

  function copyText(id) {
    const value = getValue(id) || ($(id) ? $(id).textContent : '');
    if (navigator.clipboard) navigator.clipboard.writeText(value);
  }

  function bindEvents() {
    document.querySelectorAll('.nav-button').forEach((button) => {
      button.addEventListener('click', () => showView(button.dataset.view));
    });
    $('headerNewCase').addEventListener('click', () => showView('newCase'));
    $('workspaceNewCase').addEventListener('click', () => showView('newCase'));
    $('workspaceEvidence').addEventListener('click', () => showView('evidence'));
    $('loadSelectedCase').addEventListener('click', loadSelectedCase);
    $('generateTriage').addEventListener('click', generateTriage);
    $('analyzeEvidence').addEventListener('click', analyzeEvidence);
    $('generateWeekly').addEventListener('click', generateWeekly);
    $('copyTriage').addEventListener('click', () => copyText('triageOutput'));
    $('copyEvidence').addEventListener('click', () => copyText('evidenceOutput'));
    $('copyWeekly').addEventListener('click', () => copyText('weeklyOutput'));

    issueFields.forEach((field) => {
      $(field).addEventListener('input', generateTriage);
    });
    $('evidenceProtocolPort').addEventListener('input', analyzeEvidence);
    $('evidenceText').addEventListener('input', analyzeEvidence);
    $('weeklyNotes').addEventListener('input', generateWeekly);
  }

  function init() {
    Object.entries(initialIssue).forEach(([field, value]) => setValue(field, value));
    setValue('evidenceProtocolPort', 'TCP 1521');
    setValue('evidenceText', 'curl: connection timed out\nping works\nnslookup resolves correctly\ntraceroute stops after customer firewall');
    setValue('weeklyNotes', 'Worked with Acme on database connectivity issue.\nValidated DNS and ping.\nFound TCP timeout on port 1521.\nEscalated to network team.\nCustomer impact: production app degraded.\nNext step: confirm firewall policy and route table.');

    setText('caseCount', String(cases.length));
    setText('highSeverityCount', String(cases.filter((item) => item.severity === 'High').length));
    setText('evidenceWaitCount', String(cases.filter((item) => item.status.toLowerCase().includes('evidence')).length));

    bindEvents();
    renderCases();
    renderCaseDetail();
    showView('cases');
    generateTriage();
    analyzeEvidence();
    generateWeekly();
  }

  document.addEventListener('DOMContentLoaded', init);
}());

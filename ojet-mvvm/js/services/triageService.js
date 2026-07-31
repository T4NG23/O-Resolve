(function (root, factory) {
  const service = factory();
  if (typeof define === 'function' && define.amd) {
    define([], function () {
      return service;
    });
  }
  root.OResolveTriageService = service;
}(this, function () {
  const keywordMap = {
    network: ['network', 'connectivity', 'connect', 'unreachable', 'timeout', 'tcp', 'port'],
    dns: ['dns', 'nslookup', 'dig', 'resolve', 'resolution', 'hostname'],
    firewall: ['firewall', 'blocked', 'deny', 'acl', 'nsg', 'security list', 'security group'],
    routing: ['route', 'routing', 'route table', 'traceroute', 'tracepath', 'next hop'],
    vpn: ['vpn', 'fastconnect', 'ipsec', 'tunnel', 'peering', 'private endpoint'],
    latency: ['latency', 'slow', 'packet loss', 'jitter', 'timeout'],
    listener: ['listener', 'service not listening', 'connection refused', 'refused'],
    database: ['database', 'db', '1521', 'oracle', 'listener'],
    tls: ['tls', 'ssl', 'certificate', 'handshake'],
    auth: ['auth', 'authentication', 'authorization', 'permission', 'forbidden', 'unauthorized', '401', '403', 'token', 'iam', 'sso'],
    api: ['api', 'http', 'endpoint', '500', '502', '503', '504', 'request', 'response', 'rest', 'graphql'],
    application: ['application', 'app', 'service', 'pod', 'container', 'exception', 'stack trace', 'crash'],
    performance: ['performance', 'cpu', 'memory', 'heap', 'thread', 'queue', 'throughput', 'saturation'],
    storage: ['storage', 'disk', 'volume', 'filesystem', 'iops', 'bucket', 'object', 'capacity'],
    deployment: ['deployment', 'release', 'version', 'rollback', 'config', 'configuration', 'change window'],
    integration: ['integration', 'webhook', 'connector', 'sync', 'message', 'queue', 'event'],
    data: ['data', 'schema', 'migration', 'replication', 'consistency', 'corrupt', 'stale']
  };

  function hasAny(text, words) {
    return words.some((word) => text.includes(word));
  }

  function dedupe(items) {
    return [...new Set(items.filter(Boolean))];
  }

  function bullet(items) {
    const values = items.filter(Boolean);
    return values.length ? values.map((item) => `- ${item}`).join('\n') : '- Not provided';
  }

  function numbered(items) {
    const values = items.filter(Boolean);
    return values.length ? values.map((item, index) => `${index + 1}. ${item}`).join('\n') : '1. Not enough information provided yet.';
  }

  function extractCustomer(notes) {
    const companyMatch = notes.match(/\b([A-Z][A-Za-z0-9&.-]*(?:\s+(?:Corp|Inc|LLC|Bank|Health|Systems|Cloud|Technologies|Tech)))\b/);
    if (companyMatch) return companyMatch[1];

    const withMatch = notes.match(/\b(?:with|for)\s+([A-Z][A-Za-z0-9&.-]{2,}(?:\s+[A-Z][A-Za-z0-9&.-]{2,}){0,2})\b/);
    if (!withMatch) return '';

    const candidate = withMatch[1].trim();
    const ignored = new Set(['Customer', 'DNS', 'TCP', 'VPN', 'OCI']);
    return ignored.has(candidate) ? '' : candidate;
  }

  function isNextStep(line) {
    const text = line.toLowerCase();
    return (
      text.includes('next step') ||
      text.includes('next:') ||
      text.includes('follow up') ||
      text.includes('follow-up') ||
      text.includes('action item') ||
      /^(confirm|validate|review|update|collect|check|ask|schedule|escalate)\b/.test(text)
    );
  }

  function context(issue) {
    return Object.values(issue).filter(Boolean).join('\n').toLowerCase();
  }

  function categories(issue) {
    const text = context(issue);
    const found = new Set();
    if ((issue.issueType || '').trim()) found.add(issue.issueType.toLowerCase().split(/[ /-]/)[0]);
    Object.entries(keywordMap).forEach(([name, words]) => {
      if (hasAny(text, words)) found.add(name);
    });
    if (text.includes('timeout')) {
      found.add('network');
      found.add('firewall');
      found.add('routing');
    }
    if (text.includes('ping works') || text.includes('icmp works')) found.add('firewall');
    if (text.includes('connection refused')) found.add('listener');
    if (!found.size) found.add('general');
    return found;
  }

  function confirmedFacts(issue) {
    const facts = [];
    if (issue.issueType) facts.push(`Troubleshooting area: ${issue.issueType}.`);
    if (issue.customer) facts.push(`Customer/account: ${issue.customer}.`);
    if (issue.environment) facts.push(`Environment: ${issue.environment}.`);
    if (issue.source) facts.push(`Source, caller, or affected user path: ${issue.source}.`);
    if (issue.destination) facts.push(`Affected system, dependency, or resource: ${issue.destination}.`);
    if (issue.protocolPort) facts.push(`Failing operation, protocol, port, or symptom: ${issue.protocolPort}.`);
    if (issue.errorMessage) facts.push(`Observed error: ${issue.errorMessage}.`);
    if (issue.businessImpact) facts.push(`Business impact: ${issue.businessImpact}.`);
    if (issue.startTime) facts.push(`Start time: ${issue.startTime}.`);
    if (issue.recentChanges) facts.push(`Recent changes reported: ${issue.recentChanges}.`);
    if (issue.evidence) facts.push('Diagnostic evidence has been provided for review.');
    return facts;
  }

  function missingInfo(issue) {
    const checks = {
      'Troubleshooting area or issue type': issue.issueType,
      'Customer/account name': issue.customer,
      Environment: issue.environment,
      'Affected source, caller, user group, host, or service': issue.source,
      'Affected system, dependency, endpoint, or resource': issue.destination,
      'Failing operation, protocol, port, transaction, or workflow': issue.protocolPort,
      'Exact error message': issue.errorMessage,
      'Business impact and user scope': issue.businessImpact,
      'Start time or first observed time': issue.startTime,
      'Recent configuration, release, policy, data, network, or application changes': issue.recentChanges,
      'Diagnostic evidence already collected': issue.evidence
    };
    return Object.entries(checks).filter(([, value]) => !value).map(([key]) => key);
  }

  function assumptions(issue) {
    const text = context(issue);
    const values = [];
    if (!issue.protocolPort && ['connect', 'timeout', 'unreachable', 'refused'].some((word) => text.includes(word))) {
      values.push('The issue appears to involve network connectivity, but the failing protocol and port still need confirmation.');
    }
    if (!issue.issueType) values.push('The troubleshooting area is inferred from the issue notes until the TAM confirms it.');
    if ((issue.errorMessage || '').toLowerCase().includes('timeout')) {
      values.push('A timeout can indicate filtering, routing, path loss, or a destination listener issue; it does not prove root cause by itself.');
    }
    if (hasAny(text, ['401', '403', 'unauthorized', 'forbidden'])) {
      values.push('Authorization or identity policy may be involved, but access scope and token/session details still need confirmation.');
    }
    if (hasAny(text, ['500', '502', '503', '504'])) {
      values.push('Server-side or dependency failure is possible, but logs and recent changes are needed before assigning root cause.');
    }
    if ((issue.destination || '').toLowerCase().includes('database')) {
      values.push('The destination is treated as a database endpoint based on the provided details.');
    }
    if (!values.length) values.push('The current assessment is limited to the information provided by the TAM.');
    return values;
  }

  function issueSummary(issue) {
    const subject = issue.issueSummary || 'A customer technical issue is under investigation';
    const details = [];
    if (issue.issueType) details.push(`Area: ${issue.issueType}`);
    if (issue.source && issue.destination) details.push(`scope/path: ${issue.source} to ${issue.destination}`);
    else if (issue.destination) details.push(`affected resource: ${issue.destination}`);
    if (issue.protocolPort) details.push(`operation/symptom: ${issue.protocolPort}`);
    if (issue.errorMessage) details.push(`with error: ${issue.errorMessage}`);
    if (issue.businessImpact) details.push(`Impact: ${issue.businessImpact}`);
    return details.length ? `${subject}. ${details.join('. ')}.` : subject;
  }

  function clarifyingQuestions(cats) {
    const questions = [
      'Who or what is affected: all users, one user group, one host, one service, one region, or one workflow?',
      'What is the exact failing action, transaction, endpoint, command, or user path?',
      'When was the issue first observed, and was there a last-known-good time?',
      'What changed recently across configuration, release, access policy, data, dependency, or infrastructure?',
      'Can the issue be reproduced consistently, and is there a known-good comparison path?'
    ];
    if (cats.has('network') || cats.has('firewall') || cats.has('routing')) {
      questions.push('What exact source IP/CIDR, destination IP/hostname, protocol, and port should be tested?');
    }
    if (cats.has('dns')) questions.push('Does the source resolve the destination DNS name to the expected IP address?');
    if (cats.has('vpn')) questions.push('Are VPN/FastConnect/private peering tunnels healthy, stable, and passing traffic for the expected prefixes?');
    if (cats.has('latency')) questions.push('Is the problem constant or intermittent, and are there packet-loss or latency measurements over time?');
    if (cats.has('database')) questions.push('Is the database listener active and accepting connections from the source network?');
    if (cats.has('auth')) questions.push('Which identity, role, token, policy, or permission path is used for the failing request?');
    if (cats.has('api') || cats.has('application')) questions.push('What request ID, correlation ID, status code, stack trace, or application log entry matches the failure window?');
    if (cats.has('performance')) questions.push('What CPU, memory, queue depth, latency percentile, throughput, or saturation metric changed during the failure window?');
    if (cats.has('storage')) questions.push('Is capacity, IOPS, permission, mount state, object access, or backend storage health affected?');
    if (cats.has('deployment')) questions.push('What release, config, feature flag, or rollback state changed around the last-known-good time?');
    if (cats.has('data')) questions.push('Did schema, migration, replication, data freshness, or data quality change before the issue started?');
    return questions;
  }

  function likelyCauses(issue, cats) {
    const text = context(issue);
    let causes = [];
    if (cats.has('firewall')) causes.push('Firewall, security list, NSG, ACL, or customer policy blocking the application port.');
    if (cats.has('routing')) causes.push('Incorrect or missing route table entry, next-hop issue, asymmetric routing, or path filtering.');
    if (cats.has('dns')) causes.push('DNS resolution mismatch, stale record, split-horizon DNS issue, or hostname resolving to an unexpected address.');
    if (cats.has('listener')) causes.push('Destination service is not listening, is refusing connections, or is bound to a different interface/port.');
    if (cats.has('vpn')) causes.push('VPN, FastConnect, peering, or private endpoint reachability issue.');
    if (cats.has('latency')) causes.push('Packet loss, congestion, MTU/MSS mismatch, or intermittent network degradation.');
    if (cats.has('tls')) causes.push('TLS/certificate handshake failure or protocol mismatch.');
    if (cats.has('auth')) causes.push('Expired token, missing role, incorrect policy, permission boundary, SSO/session issue, or identity mapping mismatch.');
    if (cats.has('api')) causes.push('API dependency failure, bad request payload, rate limiting, unavailable upstream service, or server-side error.');
    if (cats.has('application')) causes.push('Application exception, bad configuration, unhealthy process/container, dependency timeout, or resource exhaustion.');
    if (cats.has('performance')) causes.push('Resource saturation, high concurrency, queue buildup, slow dependency, lock contention, or capacity limit.');
    if (cats.has('storage')) causes.push('Storage capacity, mount, permission, throughput, object access, or backend health issue.');
    if (cats.has('deployment')) causes.push('Recent release, configuration change, feature flag, secret rotation, or rollback mismatch.');
    if (cats.has('integration')) causes.push('Connector, webhook, queue, event subscription, payload mapping, or downstream dependency issue.');
    if (cats.has('data')) causes.push('Schema mismatch, migration problem, stale replication, missing records, or data quality issue.');
    if (text.includes('timeout') && text.includes('ping works')) {
      causes.unshift('Port-specific filtering or destination listener issue, because ICMP may work while the application port fails.');
    }
    if (hasAny(text, ['401', '403', 'unauthorized', 'forbidden'])) {
      causes.unshift('Authentication or authorization failure for the identity used by the request.');
    }
    if (hasAny(text, ['500', '502', '503', '504'])) {
      causes.unshift('Server-side, gateway, or upstream dependency failure during the request path.');
    }
    if (!causes.length) {
      causes = [
        'Recent configuration, release, policy, or dependency change.',
        'Service health, capacity, or application runtime issue.',
        'Access, identity, permission, or token problem.',
        'Data, schema, integration, or downstream dependency issue.',
        'Network path, DNS, route, firewall, or endpoint reachability issue.'
      ];
    }
    return dedupe(causes);
  }

  function recommendedSteps(issue, cats) {
    const operation = issue.protocolPort || 'the failing operation, protocol, port, or workflow';
    const steps = [
      'Confirm impact scope, affected environment, start time, last-known-good time, and the exact failing workflow.',
      `Reproduce or validate ${operation} from the affected path and compare it with a known-good path if one exists.`,
      'Review recent changes across release, configuration, access policy, dependency, network, and data layers.'
    ];
    if (cats.has('dns') || (!issue.destination && cats.has('network'))) steps.push('Validate DNS resolution from the source and confirm the resolved IP matches the expected destination.');
    if (cats.has('routing') || cats.has('firewall')) {
      steps.push('Review route tables, next hops, security lists, NSGs, network ACLs, and customer firewall policy for the source-to-destination path.');
      steps.push('Check whether traceroute, tracepath, or path visualization stops at a predictable hop and correlate that hop with the network design.');
    }
    if (cats.has('vpn')) steps.push('Verify VPN/FastConnect/private peering tunnel state, advertised prefixes, and route propagation.');
    if (cats.has('network')) steps.push(`Run a safe protocol-specific test for ${operation} from the affected source or caller.`);
    if (cats.has('database') || cats.has('listener')) steps.push(`Confirm the destination service or database listener is healthy for ${operation}.`);
    if (cats.has('latency')) steps.push('Collect time-bounded latency and packet-loss measurements from both customer and cloud sides.');
    if (cats.has('auth')) steps.push('Validate the failing identity, token/session freshness, group membership, roles, permission policy, and audit logs.');
    if (cats.has('api') || cats.has('application')) steps.push('Correlate request ID, status code, stack trace, service logs, dependency logs, and deployment version for the failure window.');
    if (cats.has('performance')) steps.push('Compare latency percentiles, CPU, memory, queue depth, thread pools, connection pools, and dependency timings during the incident window.');
    if (cats.has('storage')) steps.push('Validate storage capacity, permissions, mount/object access, IOPS/throughput, and backend service health.');
    if (cats.has('deployment')) steps.push('Compare current release, configuration, feature flags, secrets, and rollback status against the last-known-good state.');
    if (cats.has('integration')) steps.push('Inspect payload shape, queue/event status, connector health, retry/dead-letter records, and downstream dependency responses.');
    if (cats.has('data')) steps.push('Validate schema version, migration state, replication freshness, expected records, and recent data changes.');
    steps.push('Document confirmed facts separately from hypotheses before escalating or recommending configuration changes.');
    return dedupe(steps);
  }

  function evidenceToCollect(cats) {
    const items = [
      'Exact timestamp and timezone for the failure and any last-known-good test.',
      'Affected customer/account, environment, user group, service, workflow, and business impact.',
      'Exact error message, status code, request ID, correlation ID, log excerpt, or screenshot from the failure window.',
      'Known-good comparison evidence from a working user, host, service, region, or workflow.',
      'Recent release, configuration, permission, data, dependency, or infrastructure changes.'
    ];
    if (cats.has('network') || cats.has('firewall') || cats.has('routing')) {
      items.push('Source IP/CIDR, destination hostname/IP, protocol, port, DNS lookup, TCP test, and path test output.');
      items.push('Screenshots or exported rules for relevant firewall, security list, NSG, ACL, and route table entries.');
    }
    if (cats.has('vpn')) items.push('VPN/FastConnect tunnel state, BGP route advertisements, and relevant route propagation details.');
    if (cats.has('latency')) items.push('Packet loss and latency measurements across a defined time window.');
    if (cats.has('auth')) items.push('Audit log entry, token/session age, role/group membership, policy evaluation, and exact principal used.');
    if (cats.has('api') || cats.has('application')) items.push('Application logs, request/response sample, stack trace, health check status, and deployment version.');
    if (cats.has('database')) items.push('Database listener/connection status, query or connection error, locks, sessions, wait events, and recent DB changes.');
    if (cats.has('performance')) items.push('CPU, memory, queue depth, connection pool, latency percentile, throughput, and dependency timing metrics.');
    if (cats.has('storage')) items.push('Capacity, mount/object access result, permissions, throughput/IOPS metrics, and backend storage status.');
    if (cats.has('deployment')) items.push('Release version, config diff, feature flag state, secret rotation details, and rollback/roll-forward notes.');
    if (cats.has('integration')) items.push('Payload sample, queue/dead-letter status, webhook logs, connector health, retry history, and downstream response.');
    if (cats.has('data')) items.push('Schema version, migration logs, replication lag, sample record IDs, and data freshness checks.');
    return items;
  }

  function hypothesisText(causes) {
    const hypothesis = (causes[0] || 'connectivity issue remains under investigation').replace(/\.$/, '');
    return `Based on the available evidence, the issue may be related to ${hypothesis.charAt(0).toLowerCase() + hypothesis.slice(1)}. This is not confirmed yet.`;
  }

  function generateTriage(issue) {
    const cats = categories(issue);
    const facts = confirmedFacts(issue);
    const missing = missingInfo(issue);
    const causes = likelyCauses(issue, cats);
    const steps = recommendedSteps(issue, cats);

    return `## Issue Summary

${issueSummary(issue)}

## Confirmed Facts
${bullet(facts)}

## Assumptions / Not Yet Confirmed
${bullet(assumptions(issue))}

## Missing Information
${bullet(missing)}

## Clarifying Questions
${numbered(clarifyingQuestions(cats))}

## Likely Causes
${numbered(causes)}

## Recommended Troubleshooting Steps
${numbered(steps)}

## Evidence To Collect
${bullet(evidenceToCollect(cats))}

## Escalation Summary

**Customer:** ${issue.customer || 'Not provided'}
**Troubleshooting Area:** ${issue.issueType || 'Not provided'}
**Environment:** ${issue.environment || 'Not provided'}
**Issue:** ${issue.issueSummary || 'Technical issue under investigation'}
**Impact:** ${issue.businessImpact || 'Not provided'}
**Start Time:** ${issue.startTime || 'Not provided'}
**Source / Caller / Affected Path:** ${issue.source || 'Not provided'}
**Affected System / Resource / Dependency:** ${issue.destination || 'Not provided'}
**Failing Operation / Protocol / Port:** ${issue.protocolPort || 'Not provided'}

### Confirmed Facts
${bullet(facts)}

### Evidence Collected
${issue.evidence || 'Not provided'}

### Current Hypothesis
${hypothesisText(causes)}

### Help Requested
Please validate the affected path with the appropriate owner team and confirm whether configuration, access policy, service health, dependency state, data state, and any relevant network controls match the intended design.

### Next Steps
${bullet(steps.slice(0, 4))}
`;
  }

  function generateClarifyingQuestions(issue) {
    const cats = categories(issue);
    const missing = missingInfo(issue);

    return `## Clarifying Questions

${numbered(clarifyingQuestions(cats))}

## Missing Information
${bullet(missing)}

## Evidence To Request
${bullet(evidenceToCollect(cats))}

## TAM Guardrail
- Ask for diagnostic evidence before recommending configuration changes.
- Keep confirmed facts separate from hypotheses during the customer call.
`;
  }

  function generateEscalationSummary(issue) {
    const cats = categories(issue);
    const facts = confirmedFacts(issue);
    const causes = likelyCauses(issue, cats);
    const steps = recommendedSteps(issue, cats);

    return `## Escalation Summary

**Customer:** ${issue.customer || 'Not provided'}
**Troubleshooting Area:** ${issue.issueType || 'Not provided'}
**Environment:** ${issue.environment || 'Not provided'}
**Business Impact:** ${issue.businessImpact || 'Not provided'}
**Issue:** ${issue.issueSummary || 'Technical issue under investigation'}
**Source / Caller / Affected Path:** ${issue.source || 'Not provided'}
**Affected System / Resource / Dependency:** ${issue.destination || 'Not provided'}
**Failing Operation / Protocol / Port:** ${issue.protocolPort || 'Not provided'}
**Timeline:** ${issue.startTime || 'Not provided'}

### Evidence Collected
${issue.evidence || 'Not provided'}

### Confirmed Facts
${bullet(facts)}

### Assumptions / Not Yet Confirmed
${bullet(assumptions(issue))}

### Current Hypothesis
${hypothesisText(causes)}

### Help Requested
Please validate the affected path with the right service, platform, access, data, or network owner and confirm that configuration, permissions, service health, dependency state, and relevant controls match the intended design.

### Next Steps
${bullet(steps.slice(0, 5))}
`;
  }

  function generateCustomerUpdate(issue) {
    const cats = categories(issue);
    const causes = likelyCauses(issue, cats);
    const steps = recommendedSteps(issue, cats);
    const missing = missingInfo(issue);

    return `## Customer Update Draft

Hi${issue.customer ? ` ${issue.customer} team` : ''},

We are continuing to investigate the reported technical issue${issue.destination ? ` affecting ${issue.destination}` : ''}${issue.protocolPort ? ` for ${issue.protocolPort}` : ''}. At this stage, we are separating confirmed facts from assumptions and validating the affected path before recommending any configuration changes.

### Current Understanding
${bullet([
      issue.issueType ? `Troubleshooting area: ${issue.issueType}.` : '',
      issue.issueSummary || 'Technical issue is under investigation.',
      issue.businessImpact ? `Impact reported: ${issue.businessImpact}.` : '',
      issue.errorMessage ? `Observed error: ${issue.errorMessage}.` : '',
      issue.evidence ? 'Initial diagnostic evidence has been provided.' : ''
    ])}

### Working Hypothesis
${hypothesisText(causes)}

### Next Checks
${bullet(steps.slice(0, 4))}

### Information Requested
${bullet(missing.slice(0, 5))}
`;
  }

  function weeklyReportFromIssue(issue) {
    const cats = categories(issue);
    const causes = likelyCauses(issue, cats);
    const steps = recommendedSteps(issue, cats);
    const customerLabel = issue.customer || 'Customer';

    return `## Weekly Report Entry

### Customer Work Completed
- ${customerLabel}: Supported investigation of ${issue.issueSummary || 'a technical troubleshooting issue'}${issue.environment ? ` in ${issue.environment}` : ''}.

### Key Progress
${bullet([
      issue.evidence ? 'Collected and organized initial diagnostic evidence.' : 'Identified required diagnostic evidence to collect.',
      issue.protocolPort ? `Focused troubleshooting on ${issue.protocolPort}.` : 'Identified that the failing operation or workflow still needs confirmation.',
      'Prepared structured triage guidance and an escalation-ready summary.'
    ])}

### Open Risks / Blockers
${bullet([
      issue.businessImpact || '',
      `Current hypothesis remains unconfirmed: ${causes[0] || 'configuration, access, service health, dependency, data, or network issue'}`,
      'Additional owner validation may be required before any configuration change.'
    ])}

### Next Steps
${bullet(steps.slice(0, 5))}

### Items Requiring Follow-Up
${bullet([
      issue.recentChanges ? `Confirm recent changes: ${issue.recentChanges}.` : 'Confirm recent configuration, release, access policy, data, dependency, network, or application changes.',
      'Track customer response and update the case notes after validation.'
    ])}
`;
  }

  function suggestSeverity(issue) {
    const text = context(issue);
    if (hasAny(text, ['production', 'prod', 'outage', 'unavailable', 'down', 'all users', 'data loss', 'security incident', 'sev1', 'p1', 'critical'])) {
      return 'High';
    }
    if (hasAny(text, ['degraded', 'latency', 'intermittent', 'packet loss', 'subset', 'waiting', 'partial', 'unauthorized', 'forbidden', '500', 'sev2', 'p2'])) {
      return 'Medium';
    }
    return 'Low';
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function redactKnownValue(text, value, label) {
    const clean = String(value || '').trim();
    if (clean.length < 3) return text;
    return text.replace(new RegExp(escapeRegExp(clean), 'g'), `[${label}]`);
  }

  function redactSensitive(value, issue) {
    let redacted = String(value || '')
      .replace(/\bocid1\.[A-Za-z0-9._-]+\b/g, '[OCID]')
      .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[ACCESS_KEY]')
      .replace(/\b(?:sk|pk)_[A-Za-z0-9]{20,}\b/g, '[TOKEN]')
      .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[JWT]')
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL]')
      .replace(/\b(?:https?:\/\/|www\.)[^\s)]+/gi, '[URL]')
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?:\/\d{1,2})?\b/g, '[IP/CIDR]')
      .replace(/\b(?:SR|INC|BUG|TICKET|JIRA)[-#:\s]*\d+\b/gi, '[TICKET]')
      .replace(/\+?\d[\d .()-]{8,}\d/g, '[PHONE]');

    if (issue) {
      redacted = redactKnownValue(redacted, issue.customer, 'CUSTOMER');
      redacted = redactKnownValue(redacted, issue.source, 'SOURCE');
      redacted = redactKnownValue(redacted, issue.destination, 'AFFECTED_RESOURCE');
    }
    return redacted;
  }

  function analyzeEvidence(raw, issue) {
    const text = raw.toLowerCase();
    const cats = categories({
      issueType: issue && issue.issueType,
      issueSummary: raw,
      freeText: raw,
      evidence: raw,
      protocolPort: issue && issue.protocolPort
    });
    const confirms = [];
    const gaps = [];
    const interpretations = [];
    const nextChecks = [];

    if (hasAny(text, ['nslookup', 'dig', 'resolves', 'resolved', 'dns works'])) {
      confirms.push('DNS resolution appears to have been tested.');
      if (hasAny(text, ['valid', 'expected', 'correct', 'returns'])) interpretations.push('DNS may be working if the returned address matches the expected destination.');
      else gaps.push('The output does not confirm whether the resolved address is the expected one.');
    }
    if (hasAny(text, ['ping works', 'icmp works', '0% packet loss', 'bytes from', 'reply from'])) {
      confirms.push('Basic ICMP reachability appears to work from at least one source.');
      interpretations.push('ICMP success does not prove the application port is reachable.');
    }
    if (hasAny(text, ['connection timed out', 'timed out', 'timeout', 'operation timed out'])) {
      confirms.push('A timeout was observed for at least one connection attempt.');
      interpretations.push('Timeouts often point to filtering, routing loss, path issues, or a listener that is not responding.');
      nextChecks.push('Validate firewall/security policy and route tables for the exact source, destination, protocol, and port.');
    }
    if (hasAny(text, ['traceroute', 'tracepath', 'stops', '* * *', 'hop'])) {
      confirms.push('Path tracing evidence was provided.');
      interpretations.push('A traceroute stopping at a hop can indicate filtering or lack of ICMP response, but it does not alone prove where application traffic is blocked.');
      nextChecks.push('Map the last visible hop to the expected network path and compare with firewall or route policy.');
    }
    if (hasAny(text, ['401', 'unauthorized', '403', 'forbidden', 'permission denied', 'access denied'])) {
      confirms.push('The evidence includes an authorization or permission-style failure.');
      interpretations.push('Access policy, token/session state, role mapping, or identity context should be validated before assuming service failure.');
      nextChecks.push('Check audit logs, principal identity, token/session age, role/group membership, and the effective permission policy.');
    }
    if (hasAny(text, ['500', '502', '503', '504', 'internal server error', 'bad gateway', 'service unavailable'])) {
      confirms.push('The evidence includes a server-side, gateway, or upstream service error.');
      interpretations.push('The failing component may be healthy enough to respond but failing during processing or dependency calls.');
      nextChecks.push('Correlate request IDs with application logs, dependency logs, health checks, and recent deployment/configuration changes.');
    }
    if (hasAny(text, ['exception', 'stack trace', 'nullpointer', 'traceback', 'panic', 'crash', 'oom', 'out of memory'])) {
      confirms.push('Application runtime error evidence was provided.');
      interpretations.push('The issue may be inside application logic, configuration, runtime resources, or a failing dependency.');
      nextChecks.push('Review stack traces, recent releases, configuration changes, resource usage, and dependency responses for the same time window.');
    }
    if (hasAny(text, ['cpu', 'memory', 'latency', 'p95', 'p99', 'queue', 'thread', 'connection pool', 'timeout waiting'])) {
      confirms.push('Performance or capacity evidence was provided.');
      interpretations.push('Resource saturation, queueing, lock contention, or slow dependencies may be contributing to the symptom.');
      nextChecks.push('Compare latency percentiles, CPU, memory, queue depth, thread pools, connection pools, and dependency timings against baseline.');
    }
    if (hasAny(text, ['lock', 'deadlock', 'replication lag', 'schema', 'migration', 'query', 'ora-', 'sql', 'database'])) {
      confirms.push('Database or data-layer evidence was provided.');
      interpretations.push('The investigation should include listener/connection health, query behavior, locks, schema changes, and replication/data freshness.');
      nextChecks.push('Review database sessions, wait events, locks, recent schema/migration changes, listener state, and relevant query errors.');
    }
    if (hasAny(text, ['deployed', 'release', 'version', 'rollback', 'feature flag', 'config', 'secret rotation'])) {
      confirms.push('Release or configuration-change evidence was provided.');
      interpretations.push('Recent change correlation may be important, but timing alone does not prove the change caused the issue.');
      nextChecks.push('Compare current release/configuration/feature flags/secrets with the last-known-good state and check rollback or mitigation options with the owner team.');
    }
    if (issue && issue.protocolPort) gaps.push(`Evidence should show an explicit validation for ${issue.protocolPort} from the affected path.`);
    else gaps.push('The failing operation, endpoint, protocol, port, or workflow should be explicitly confirmed.');
    if (cats.has('auth')) gaps.push('The evidence should identify the exact principal, role, token/session context, and policy path used by the failing request.');
    if (cats.has('api') || cats.has('application')) gaps.push('The evidence should include request IDs, application logs, dependency responses, and deployment/configuration version.');

    if (!confirms.length) confirms.push('The pasted notes do not contain enough recognizable diagnostic evidence to confirm a technical finding.');
    if (!interpretations.length) interpretations.push('The evidence is incomplete, so the safest conclusion is that the issue remains under investigation.');
    if (!nextChecks.length) {
      nextChecks.push('Collect the exact failure timestamp, error message, affected workflow, relevant logs, owner evidence, and recent change history.');
      nextChecks.push('Compare failing and working paths if a known-good source exists.');
    }

    return `## Evidence Summary

### What The Evidence Confirms
${bullet(dedupe(confirms))}

### What The Evidence Does Not Confirm
${bullet(dedupe(gaps))}

### Likely Interpretation
${bullet(dedupe(interpretations))}

### Recommended Next Checks
${bullet(dedupe(nextChecks))}

### Risks Or Gaps
${bullet([
      'Do not claim root cause until the evidence from the affected workflow, owner system, recent changes, and comparison path aligns.',
      'Avoid recommending disruptive configuration changes without owner review.'
    ])}
`;
  }

  function weeklyReport(notes) {
    const lines = notes.split(/\n+/).map((line) => line.replace(/^[-*]\s*/, '').trim()).filter(Boolean);
    const meaningfulLines = lines.filter((line) => line.length >= 8 || /\b[A-Z][A-Za-z0-9&.-]{2,}\b/.test(line));
    const progress = lines.filter((line) => hasAny(line.toLowerCase(), ['confirmed', 'validated', 'found', 'prepared', 'completed', 'resolved', 'identified']));
    const risks = lines.filter((line) => hasAny(line.toLowerCase(), ['risk', 'block', 'impact', 'degraded', 'outage', 'pending', 'waiting']));
    const nextSteps = lines.filter(isNextStep);
    const followUps = lines.filter((line) => hasAny(line.toLowerCase(), ['follow-up', 'follow up', 'action item', 'owner', 'waiting', 'pending', 'need to', 'needs']));
    const customer = extractCustomer(notes);
    const workCompleted = meaningfulLines.length
      ? [`${customer ? `${customer}: ` : ''}${meaningfulLines[0]}`]
      : ['No weekly notes were provided. Add customer work, progress, risks, and next steps to generate a useful report.'];
    const progressItems = progress.length ? progress : meaningfulLines.slice(1, 4);

    return `## Weekly Summary

### Customer Work Completed
${bullet(workCompleted)}

### Key Progress
${bullet(progressItems.length ? progressItems : ['No progress details were provided.'])}

### Open Risks / Blockers
${bullet(risks.length ? risks : ['No risks or blockers were provided in the notes.'])}

### Next Steps
${bullet(nextSteps.length ? nextSteps : ['No next steps were provided in the notes.'])}

### Items Requiring Follow-Up
${bullet(followUps.length ? followUps : ['No follow-up items were provided in the notes.'])}
`;
  }

  return {
    generateTriage,
    generateClarifyingQuestions,
    generateEscalationSummary,
    generateCustomerUpdate,
    weeklyReportFromIssue,
    analyzeEvidence,
    weeklyReport,
    suggestSeverity,
    redactSensitive
  };
}));

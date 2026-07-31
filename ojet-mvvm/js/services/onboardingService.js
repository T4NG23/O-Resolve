define([], function () {
  const cloudPatterns = {
    azure: {
      name: 'Microsoft Azure',
      privateLink: 'Oracle Interconnect for Azure or FastConnect with ExpressRoute',
      identity: 'Microsoft Entra ID federation and OCI IAM mapping',
      networkOwner: 'OCI network lead + Azure network lead'
    },
    aws: {
      name: 'Amazon Web Services',
      privateLink: 'OCI FastConnect with AWS Direct Connect through an approved partner',
      identity: 'AWS IAM Identity Center federation and OCI IAM mapping',
      networkOwner: 'OCI network lead + AWS network lead'
    },
    gcp: {
      name: 'Google Cloud',
      privateLink: 'OCI FastConnect with Google Cloud Partner Interconnect',
      identity: 'Cloud Identity federation and OCI IAM mapping',
      networkOwner: 'OCI network lead + Google Cloud network lead'
    },
    other: {
      name: 'Partner cloud',
      privateLink: 'OCI FastConnect with the partner cloud private connectivity service',
      identity: 'Federated identity with mapped OCI IAM groups',
      networkOwner: 'Network leads for both cloud environments'
    }
  };

  function value(input, fallback) {
    return String(input || '').trim() || fallback;
  }

  function task(workstream, action, owner, requiredInput, exitCriteria, ready) {
    return {
      id: `${workstream}-${action}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      workstream,
      action,
      owner,
      requiredInput,
      exitCriteria,
      status: ready ? 'Ready to confirm' : 'Input needed',
      statusClass: ready ? 'ready' : 'missing'
    };
  }

  function generate(input) {
    const cloud = cloudPatterns[input.partnerCloud] || cloudPatterns.other;
    const project = value(input.projectName, 'Unnamed multicloud project');
    const customer = value(input.customer, 'Customer not provided');
    const environment = value(input.environment, 'Environment not provided');
    const ociRegion = value(input.ociRegion, 'OCI region required');
    const partnerRegion = value(input.partnerRegion, `${cloud.name} region required`);
    const targetDate = value(input.targetDate, 'Target date required');
    const connectivity = input.connectivityMode === 'private'
      ? cloud.privateLink
      : input.connectivityMode === 'vpn'
        ? 'Site-to-site VPN between OCI and the partner cloud'
        : 'Public TLS endpoints with strict IP allowlisting and API controls';
    const rows = [
      task('Foundation', 'Confirm cloud accounts, subscriptions, and commercial entitlements', 'Sales / Account team', `OCI tenancy and ${cloud.name} account or subscription identifiers`, 'Both environments and consumption models are approved', false),
      task('Foundation', 'Confirm regions, environments, compartments, and landing zones', 'Cloud architects', `${ociRegion}; ${partnerRegion}; ${environment}`, 'Deployment targets and resource hierarchy are documented', Boolean(input.ociRegion && input.partnerRegion && input.environment)),
      task('Foundation', 'Agree delivery milestones and escalation path', 'Project manager', `${targetDate}; project: ${project}`, 'Milestones, RAID owner, and escalation contacts are accepted', Boolean(input.targetDate)),
      task('Governance', 'Assign provisioning and validation owners', 'Project manager', 'Sales, solution architect, network, identity, security, application, and operations owners', 'Every checklist row has one accountable owner', false),
      task('Governance', 'Define tags, budgets, quotas, and cost allocation', 'FinOps / Cloud governance', `${customer}; cost center and budget thresholds`, 'Tags and budget alerts are enforced in both clouds', Boolean(input.customer)),
      task('Network', 'Approve the cross-cloud connectivity design', cloud.networkOwner, connectivity, 'Architecture diagram and service selection are approved', Boolean(input.connectivityMode)),
      task('Network', 'Validate non-overlapping CIDRs, routing, DNS, and MTU', cloud.networkOwner, 'VCN/VNet CIDRs, route domains, DNS zones, resolver paths, and MTU', 'Bidirectional route and name-resolution tests pass', false),
      task('Network', 'Complete firewall rules and target allowlisting', 'Security + application network owners', 'Source/destination IPs, ports, protocols, endpoints, and outbound addresses', 'Documented connection tests pass for each application flow', false),
      task('Identity', 'Implement workforce identity federation', 'IAM leads', cloud.identity, 'Named test users can sign in with least-privilege group mapping', Boolean(input.identityModel)),
      task('Identity', 'Define workload identities and privileged access', 'IAM + application leads', value(input.identityModel, 'Identity model required'), 'Service identities, break-glass access, and credential rotation are approved', Boolean(input.identityModel)),
      task('Security', 'Confirm data classification, residency, and compliance controls', 'Security / Compliance', value(input.dataClassification, 'Data classification and residency required'), 'Security review records accepted controls and exceptions', Boolean(input.dataClassification)),
      task('Security', 'Agree encryption, secrets, certificates, and key ownership', 'Security architects', 'KMS ownership, BYOK/HYOK decision, certificate issuer, aliases, and rotation dates', 'TLS, secrets, and key rotation tests pass', false),
      task('Platform', 'Finalize the cross-cloud service BOM and capacity', 'Solution architect', value(input.workload, 'Workload and service inventory required'), 'BOM contains service, edition, shape, storage, scaling, license, and backup inputs', Boolean(input.workload)),
      task('Platform', 'Automate repeatable provisioning', 'Cloud engineering', value(input.provisioningMethod, 'Terraform, Resource Manager, CLI, or approved pipeline'), 'Versioned deployment completes successfully in a non-production environment', Boolean(input.provisioningMethod)),
      task('Data', 'Define migration and ongoing data movement', 'Data / Application leads', input.dataMigration ? 'Sources, targets, volume, transfer rate, cutover, validation, rollback, and data sync' : 'Confirm that no data migration or replication is required', 'Reconciliation and cutover criteria are signed off', true),
      task('Resilience', 'Confirm availability, backup, RPO, and RTO', 'Service owners', input.disasterRecovery ? 'Primary/DR topology, paired regions, failover method, RPO, and RTO' : 'Document accepted no-DR decision and backup requirements', 'Restore test and failover evidence meet approved targets', Boolean(input.disasterRecovery || input.environment)),
      task('Operations', 'Integrate logging, monitoring, alerting, and incident routing', 'Operations / SRE', 'Metrics, logs, traces, notification channels, service desk queue, and severity model', 'Synthetic flow alerts reach the named operations owner', false),
      task('Operations', 'Complete support handoff and post-provisioning validation', 'Transition manager', 'Runbooks, CMDB, support contacts, access URLs, roles, network tests, certificates, and first workload test', 'All acceptance checks pass and operations signs the handoff', false)
    ];
    const blockers = rows.filter((row) => row.statusClass === 'missing').length;
    return {
      project,
      customer,
      environment,
      cloudName: cloud.name,
      routeLabel: `OCI ${ociRegion} ↔ ${cloud.name} ${partnerRegion}`,
      connectivity,
      targetDate,
      generatedAt: new Date().toISOString(),
      tasks: rows,
      taskCount: rows.length,
      blockerCount: blockers,
      readyCount: rows.length - blockers,
      workstreamCount: new Set(rows.map((row) => row.workstream)).size
    };
  }

  function toCsv(plan) {
    const quote = (item) => `"${String(item == null ? '' : item).replace(/"/g, '""')}"`;
    return [
      ['Workstream', 'Action', 'Owner', 'Required input', 'Exit criteria', 'Status'],
      ...plan.tasks.map((row) => [row.workstream, row.action, row.owner, row.requiredInput, row.exitCriteria, row.status])
    ].map((row) => row.map(quote).join(',')).join('\r\n');
  }

  function toMarkdown(plan) {
    return [
      `# ${plan.project} — Multicloud Onboarding`,
      '',
      `Customer: ${plan.customer}`,
      `Environment: ${plan.environment}`,
      `Cloud route: ${plan.routeLabel}`,
      `Connectivity: ${plan.connectivity}`,
      `Target date: ${plan.targetDate}`,
      '',
      ...plan.tasks.flatMap((row) => [
        `## ${row.workstream}: ${row.action}`,
        `- Owner: ${row.owner}`,
        `- Required input: ${row.requiredInput}`,
        `- Exit criteria: ${row.exitCriteria}`,
        `- Status: ${row.status}`,
        ''
      ])
    ].join('\n');
  }

  return { generate, toCsv, toMarkdown };
});

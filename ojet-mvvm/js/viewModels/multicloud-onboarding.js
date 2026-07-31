define(['knockout', 'services/onboardingService'], function (ko, onboardingService) {
  const draftKey = 'o-resolve-multicloud-onboarding-draft';
  const planKey = 'o-resolve-multicloud-onboarding-plan';

  function safeRead(keyName, fallback) {
    try {
      const saved = window.localStorage.getItem(keyName);
      return saved ? JSON.parse(saved) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function download(name, content, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    URL.revokeObjectURL(link.href);
    document.body.removeChild(link);
  }

  function MulticloudOnboardingViewModel(params) {
    this.shell = params.shell;
    const saved = safeRead(draftKey, {});
    this.projectName = ko.observable(saved.projectName || '');
    this.customer = ko.observable(saved.customer || '');
    this.environment = ko.observable(saved.environment || 'Production');
    this.ociRegion = ko.observable(saved.ociRegion || '');
    this.partnerCloud = ko.observable(saved.partnerCloud || 'azure');
    this.partnerRegion = ko.observable(saved.partnerRegion || '');
    this.workload = ko.observable(saved.workload || '');
    this.targetDate = ko.observable(saved.targetDate || '');
    this.connectivityMode = ko.observable(saved.connectivityMode || 'private');
    this.identityModel = ko.observable(saved.identityModel || '');
    this.dataClassification = ko.observable(saved.dataClassification || '');
    this.provisioningMethod = ko.observable(saved.provisioningMethod || 'Terraform');
    this.dataMigration = ko.observable(saved.dataMigration !== undefined ? saved.dataMigration : true);
    this.disasterRecovery = ko.observable(saved.disasterRecovery || false);
    this.validationAttempted = ko.observable(false);
    this.plan = ko.observable(safeRead(planKey, null));
    this.filter = ko.observable('all');
    this.hasPlan = ko.pureComputed(() => Boolean(this.plan()));
    this.missingRequired = ko.pureComputed(() => this.validationAttempted() && !String(this.projectName()).trim());
    this.filteredTasks = ko.pureComputed(() => {
      const plan = this.plan();
      if (!plan) return [];
      if (this.filter() === 'missing') return plan.tasks.filter((row) => row.statusClass === 'missing');
      if (this.filter() === 'ready') return plan.tasks.filter((row) => row.statusClass === 'ready');
      return plan.tasks;
    });

    this.currentInput = () => ({
      projectName: this.projectName(), customer: this.customer(), environment: this.environment(),
      ociRegion: this.ociRegion(), partnerCloud: this.partnerCloud(), partnerRegion: this.partnerRegion(),
      workload: this.workload(), targetDate: this.targetDate(), connectivityMode: this.connectivityMode(),
      identityModel: this.identityModel(), dataClassification: this.dataClassification(),
      provisioningMethod: this.provisioningMethod(), dataMigration: this.dataMigration(), disasterRecovery: this.disasterRecovery()
    });

    this.generatePlan = () => {
      this.validationAttempted(true);
      if (!String(this.projectName()).trim()) return;
      const input = this.currentInput();
      const plan = onboardingService.generate(input);
      this.plan(plan);
      this.filter('all');
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(input));
        window.localStorage.setItem(planKey, JSON.stringify(plan));
      } catch (error) {
        // Browser storage is optional; generation and export still work.
      }
    };

    this.editInputs = () => {
      this.plan(null);
      try { window.localStorage.removeItem(planKey); } catch (error) { /* optional */ }
    };
    this.resetTemplate = () => {
      this.projectName('');
      this.customer('');
      this.environment('Production');
      this.ociRegion('');
      this.partnerCloud('azure');
      this.partnerRegion('');
      this.workload('');
      this.targetDate('');
      this.connectivityMode('private');
      this.identityModel('');
      this.dataClassification('');
      this.provisioningMethod('Terraform');
      this.dataMigration(true);
      this.disasterRecovery(false);
      this.validationAttempted(false);
      this.plan(null);
      try {
        window.localStorage.removeItem(draftKey);
        window.localStorage.removeItem(planKey);
      } catch (error) { /* optional */ }
    };
    this.exportPlan = () => {
      const plan = this.plan();
      if (!plan) return;
      const name = String(plan.project).replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
      download(`${name}-multicloud-onboarding.csv`, `\ufeff${onboardingService.toCsv(plan)}`, 'text/csv;charset=utf-8');
    };
    this.copyPlan = () => {
      const plan = this.plan();
      if (plan && navigator.clipboard) navigator.clipboard.writeText(onboardingService.toMarkdown(plan));
    };
  }

  return MulticloudOnboardingViewModel;
});

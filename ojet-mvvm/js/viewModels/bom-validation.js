define(['knockout', 'services/bomValidationService'], function (ko, bomValidationService) {
  const storageKey = 'o-resolve-bom-validation-latest';

  function safeReadLatest() {
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : null;
    } catch (error) {
      return null;
    }
  }

  function saveLatest(result) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ ...result, savedAt: new Date().toISOString() }));
    } catch (error) {
      // Browser storage is optional; validation still works without it.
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

  function fileSize(value) {
    if (!value) return '';
    if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }

  function BomValidationViewModel(params) {
    this.shell = params.shell;
    this.result = ko.observable(safeReadLatest());
    this.isParsing = ko.observable(false);
    this.errorMessage = ko.observable('');
    this.filter = ko.observable('all');
    this.hasResult = ko.pureComputed(() => Boolean(this.result()));
    this.fileMeta = ko.pureComputed(() => {
      const result = this.result();
      return result ? `${fileSize(result.fileSize)} · ${result.sheetCount} sheet${result.sheetCount === 1 ? '' : 's'} · ${result.rowCount} data rows` : '';
    });
    this.scoreClass = ko.pureComputed(() => {
      const score = this.result() ? this.result().score : 0;
      if (score >= 85) return 'score-good';
      if (score >= 60) return 'score-warning';
      return 'score-risk';
    });
    this.filteredFindings = ko.pureComputed(() => {
      const result = this.result();
      if (!result) return [];
      const selected = this.filter();
      if (selected === 'missing') return result.findings.filter((finding) => finding.status === 'missing');
      if (selected === 'ready') return result.findings.filter((finding) => finding.status === 'ready');
      return result.findings;
    });
    this.resultServiceSummary = ko.pureComputed(() => {
      const result = this.result();
      return result ? result.serviceNames.join(', ') : '';
    });

    this.uploadWorkbook = async (viewModel, event) => {
      const file = event && event.target && event.target.files ? event.target.files[0] : null;
      if (!file) return;
      this.isParsing(true);
      this.errorMessage('');
      this.filter('all');
      try {
        const workbook = await bomValidationService.readWorkbook(file);
        const result = bomValidationService.validateWorkbook(workbook);
        this.result(result);
        saveLatest(result);
      } catch (error) {
        this.errorMessage(error && error.message ? error.message : 'The workbook could not be validated.');
      } finally {
        this.isParsing(false);
        event.target.value = '';
      }
    };

    this.clearResult = () => {
      this.result(null);
      this.errorMessage('');
      try { window.localStorage.removeItem(storageKey); } catch (error) { /* optional */ }
    };

    this.exportChecklist = () => {
      const result = this.result();
      if (!result) return;
      const baseName = String(result.fileName || 'bom').replace(/\.xlsx$/i, '').replace(/[^a-z0-9_-]+/gi, '-');
      download(`${baseName}-validation.csv`, `\ufeff${bomValidationService.resultToCsv(result)}`, 'text/csv;charset=utf-8');
    };

    this.copyMissing = () => {
      const result = this.result();
      if (!result || !navigator.clipboard) return;
      const missing = result.findings.filter((finding) => finding.status === 'missing');
      const text = [
        `BOM validation: ${result.fileName} (${result.score}% complete)`,
        '',
        ...missing.map((finding) => `- ${finding.service} — ${finding.field}: ${finding.recommendation}`)
      ].join('\n');
      navigator.clipboard.writeText(text);
    };
  }

  return BomValidationViewModel;
});

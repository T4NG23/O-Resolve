define([], function () {
  const decoder = new TextDecoder('utf-8');

  function normalize(value) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ')
      .trim();
  }

  function key(value) {
    return normalize(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function cellColumn(reference) {
    const match = String(reference || '').match(/^[A-Z]+/i);
    if (!match) return 0;
    return match[0].toUpperCase().split('').reduce((total, letter) => (total * 26) + letter.charCodeAt(0) - 64, 0) - 1;
  }

  function findEndOfCentralDirectory(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const floor = Math.max(0, bytes.length - 65557);
    for (let offset = bytes.length - 22; offset >= floor; offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) return offset;
    }
    throw new Error('This file is not a readable Excel workbook.');
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress Excel workbooks. Use a current Chrome, Edge, or Safari browser.');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function unzip(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const endOffset = findEndOfCentralDirectory(bytes);
    const entryCount = view.getUint16(endOffset + 10, true);
    let offset = view.getUint32(endOffset + 16, true);
    const files = {};

    for (let index = 0; index < entryCount; index += 1) {
      if (view.getUint32(offset, true) !== 0x02014b50) throw new Error('The Excel file directory is damaged.');
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localOffset = view.getUint32(offset + 42, true);
      const name = decoder.decode(bytes.slice(offset + 46, offset + 46 + nameLength));

      if (flags & 1) throw new Error('Password-protected workbooks are not supported.');
      if (!name.endsWith('/')) {
        if (view.getUint32(localOffset, true) !== 0x04034b50) throw new Error('The Excel file contains an invalid entry.');
        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
        const compressed = bytes.slice(dataOffset, dataOffset + compressedSize);
        if (method === 0) files[name] = compressed;
        else if (method === 8) files[name] = await inflateRaw(compressed);
      }
      offset += 46 + nameLength + extraLength + commentLength;
    }
    return files;
  }

  function parseXml(bytes, label) {
    const documentNode = new DOMParser().parseFromString(decoder.decode(bytes || new Uint8Array()), 'application/xml');
    if (documentNode.getElementsByTagName('parsererror').length) throw new Error(`Could not read ${label} from the workbook.`);
    return documentNode;
  }

  function descendants(node, localName) {
    return Array.from(node.getElementsByTagNameNS('*', localName));
  }

  function resolveWorkbookPath(target) {
    const parts = `xl/${String(target || '').replace(/^\//, '').replace(/^xl\//, '')}`.split('/');
    const result = [];
    parts.forEach((part) => {
      if (part === '..') result.pop();
      else if (part && part !== '.') result.push(part);
    });
    return result.join('/');
  }

  function parseSharedStrings(files) {
    if (!files['xl/sharedStrings.xml']) return [];
    const xml = parseXml(files['xl/sharedStrings.xml'], 'shared text');
    return descendants(xml, 'si').map((item) => descendants(item, 't').map((text) => text.textContent || '').join(''));
  }

  function parseWorksheet(bytes, sharedStrings) {
    const xml = parseXml(bytes, 'worksheet');
    return descendants(xml, 'row').map((rowNode) => {
      const row = [];
      descendants(rowNode, 'c').forEach((cell) => {
        const column = cellColumn(cell.getAttribute('r'));
        const type = cell.getAttribute('t');
        const valueNode = descendants(cell, 'v')[0];
        let value = valueNode ? valueNode.textContent || '' : '';
        if (type === 's' && value !== '') value = sharedStrings[Number(value)] || '';
        else if (type === 'inlineStr') value = descendants(cell, 't').map((item) => item.textContent || '').join('');
        else if (type === 'b') value = value === '1' ? 'TRUE' : 'FALSE';
        row[column] = normalize(value);
      });
      return row;
    }).filter((row) => row.some((value) => normalize(value)));
  }

  async function readWorkbook(file) {
    if (!file || !/\.xlsx$/i.test(file.name || '')) throw new Error('Choose an .xlsx Excel workbook.');
    const files = await unzip(await file.arrayBuffer());
    if (!files['xl/workbook.xml'] || !files['xl/_rels/workbook.xml.rels']) {
      throw new Error('This .xlsx file does not contain a readable workbook.');
    }
    const sharedStrings = parseSharedStrings(files);
    const workbook = parseXml(files['xl/workbook.xml'], 'workbook');
    const relationships = parseXml(files['xl/_rels/workbook.xml.rels'], 'workbook relationships');
    const relationshipMap = {};
    descendants(relationships, 'Relationship').forEach((relationship) => {
      relationshipMap[relationship.getAttribute('Id')] = resolveWorkbookPath(relationship.getAttribute('Target'));
    });
    const sheets = descendants(workbook, 'sheet').map((sheet) => {
      const relationshipId = sheet.getAttribute('r:id') || sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      const path = relationshipMap[relationshipId];
      return {
        name: normalize(sheet.getAttribute('name')) || 'Worksheet',
        rows: path && files[path] ? parseWorksheet(files[path], sharedStrings) : []
      };
    });
    if (!sheets.length) throw new Error('No worksheets were found in this workbook.');
    return { fileName: file.name, fileSize: file.size, sheets };
  }

  function tableFromSheet(sheet) {
    if (!sheet.rows.length) return { headers: [], records: [] };
    let headerIndex = sheet.rows.findIndex((row) => row.filter((cell) => normalize(cell)).length >= 3);
    if (headerIndex < 0) headerIndex = 0;
    const headers = sheet.rows[headerIndex].map((header, index) => normalize(header) || `Column ${index + 1}`);
    const records = sheet.rows.slice(headerIndex + 1).map((row, rowOffset) => {
      const values = {};
      headers.forEach((header, index) => { values[key(header)] = normalize(row[index]); });
      return {
        sheet: sheet.name,
        rowNumber: headerIndex + rowOffset + 2,
        values,
        searchText: normalize(row.join(' ')).toLowerCase()
      };
    }).filter((record) => Object.values(record.values).some(Boolean));
    return { headers, records };
  }

  function firstValue(records, aliases) {
    const aliasKeys = aliases.map(key);
    for (const record of records) {
      for (const alias of aliasKeys) {
        if (record.values[alias]) return record.values[alias];
      }
    }
    return '';
  }

  function serviceRecords(records, matcher) {
    return records.filter((record) => matcher.test(record.searchText));
  }

  const commonAliases = {
    tenancy: ['Tenancy', 'Tenancy Name', 'OCI tenancy details'],
    region: ['Region Name', 'Region', 'Target region'],
    compartment: ['Compartment', 'Compartment Name'],
    environment: ['Target Environment Name', 'Environment Type', 'DEV', 'TEST', 'UAT', 'PRD', 'PRD DR'],
    provisioning: ['Provisioning Status', 'Provisioning method'],
    service: ['Target Service', 'PaaS Service', 'Product', 'Service Type'],
    shape: ['OCI Shape', 'Shape'],
    compute: ['ADB ECPUs', 'ECPU count', 'ExaDB-D OCPUs /ADB ECPUs /ADB OCPUs/ Exascale ECPUs', 'Flex OCPUs'],
    storage: ['Oracle DB Size (GB)', 'Database Storage Size', 'Block Storage for Bare Metal/ Midtier/Essbase/ DB_IaaS', 'Spec']
  };

  const requirementSets = {
    ADB: [
      ['ADB name', ['ADB name', 'Database name', 'Target Environment Name']],
      ['DB version', ['DB version', 'Database version']],
      ['Characterset', ['Characterset', 'Character set']],
      ['National Characterset', ['National Characterset', 'National character set']],
      ['Workload type', ['Workload Type', 'Target Service', 'Service Type']],
      ['ECPU count', commonAliases.compute],
      ['Database storage size', commonAliases.storage],
      ['Compute autoscaling', ['Autoscaling for compute', 'Compute autoscaling']],
      ['Storage autoscaling', ['Autoscaling for storage', 'Storage autoscaling']],
      ['Network access type', ['Network Access Type', 'Access type']],
      ['Preferred hostname prefix', ['Preferred hostname prefix', 'Hostname prefix']],
      ['URL domain type', ['URL', 'Vanity URL', 'OPC Domain']],
      ['Certificate ownership', ['Certificate', 'Certificate ownership', 'Customer will procure certificate or Oracle']],
      ['License type', ['License', 'License type', 'BYOL', 'LICENSE_INCLUDED']],
      ['Database edition', ['Database Edition', 'Oracle AI Database Enterprise Edition', 'Oracle AI Database Standard Edition']],
      ['BYOL flexibility', ['BYOL Flexibility', 'BYOL Flexibility Needed']],
      ['Backup retention', ['Retention Policy', 'Backup retention']]
    ],
    OIC: [
      ['OCI tenancy details', commonAliases.tenancy],
      ['Target region', commonAliases.region],
      ['Compartment', commonAliases.compartment],
      ['Identity domain', ['Identity domain']],
      ['Provisioning method', commonAliases.provisioning],
      ['Instance name', ['Instance name', 'Target Environment Name']],
      ['Environment type', commonAliases.environment],
      ['Shape', commonAliases.shape],
      ['Edition', ['Edition', 'PaaS Service']],
      ['Consumption model', ['Consumption model', 'Descriptive Notes']],
      ['License type', ['License type', 'License']],
      ['Message packs / sizing', ['Message packs', 'Service Units', 'Unit Quantity']],
      ['Required features', ['Required features']],
      ['Disaster recovery requirement', ['Disaster recovery requirement', 'Environment Type']],
      ['IAM admin access', ['IAM admin access']],
      ['OIC application roles', ['OIC application roles']],
      ['Inbound access model', ['Inbound access model']],
      ['Outbound connectivity model', ['Outbound connectivity model']],
      ['Certificates and security material', ['Certificates and security material', 'Certificate']],
      ['Data retention requirement', ['Data retention requirement', 'Retention Policy']],
      ['Tags and cost allocation', ['Tags', 'Cost allocation']],
      ['Quotas and limits', ['Quotas', 'Limits']],
      ['Integration migration/source details', ['Integration migration', 'Source OIC instance']],
      ['Connectivity Agent requirement', ['Connectivity Agent']],
      ['Target system allowlisting', ['Target system allowlisting', 'Allowlisting']],
      ['Custom endpoint / DNS', ['Custom endpoint', 'DNS']],
      ['API Gateway requirement', ['API Gateway']],
      ['Post-provisioning validation criteria', ['Post-provisioning validation']]
    ],
    APEX: [
      ['OCI tenancy details', commonAliases.tenancy],
      ['Target region', commonAliases.region],
      ['Compartment', commonAliases.compartment],
      ['APEX service / workspace name', ['APEX name', 'Workspace name', 'Target Environment Name']],
      ['Environment type', commonAliases.environment],
      ['ADB dependency', ['ADB', 'Autonomous Database']],
      ['Authentication model', ['Authentication', 'Identity domain']],
      ['Network access type', ['Network Access Type', 'Access type']],
      ['Custom domain and certificate', ['Custom domain', 'Vanity URL', 'Certificate']],
      ['Backup and retention', ['Retention Policy', 'Backup retention']]
    ],
    OAC: [
      ['OCI tenancy details', commonAliases.tenancy],
      ['Target region', commonAliases.region],
      ['Compartment', commonAliases.compartment],
      ['Instance name', ['Instance name', 'Target Environment Name']],
      ['Environment type', commonAliases.environment],
      ['Edition / feature set', ['Edition', 'PaaS Service']],
      ['Capacity sizing', ['OCPU', 'Capacity', 'Unit Quantity']],
      ['Identity and access', ['Identity domain', 'IAM admin access']],
      ['Data source connectivity', ['Connectivity', 'Data source']],
      ['Network access model', ['Network Access Type', 'Access type']],
      ['Disaster recovery requirement', ['Disaster recovery requirement', 'Environment Type']]
    ],
    'OCI Core': [
      ['OCI tenancy details', commonAliases.tenancy],
      ['Target region', commonAliases.region],
      ['Compartment', commonAliases.compartment],
      ['Environment type', commonAliases.environment],
      ['Provisioning method', commonAliases.provisioning],
      ['Target service / product', commonAliases.service],
      ['Shape or service tier', commonAliases.shape],
      ['Compute sizing', ['Flex OCPUs', 'Flex RAM', 'ECPU count']],
      ['Storage sizing', commonAliases.storage],
      ['High availability / DR', ['HA', 'Disaster recovery requirement', 'PRD DR']],
      ['Network and allowlisting', ['VCN Name', 'Inbound access model', 'Outbound connectivity model']],
      ['Tags and cost allocation', ['Tags', 'Cost allocation']]
    ]
  };

  function detectedServices(records) {
    const services = [];
    const add = (name, matcher) => {
      const matches = serviceRecords(records, matcher);
      if (matches.length) services.push({ name, records: matches });
    };
    add('ADB', /\badb\b|autonomous (data|database|dw|transaction)|\batp\b/);
    add('APEX', /\bapex\b|application express/);
    add('OIC', /\boic\b|oracle integration/);
    add('OAC', /\boac\b|oracle analytics/);
    const claimed = new Set(services.flatMap((service) => service.records));
    const core = records.filter((record) => !claimed.has(record) && /shared.services|bastion|dns|proxy|load balancer|object storage|file storage|logging|streaming|vault|compute|midtier|odi@oci/.test(record.searchText));
    if (core.length) services.push({ name: 'OCI Core', records: core });
    if (!services.length && records.length) services.push({ name: 'OCI Core', records });
    return services;
  }

  function assessService(service) {
    const requirements = requirementSets[service.name] || requirementSets['OCI Core'];
    const findings = requirements.map(([label, aliases]) => {
      const value = firstValue(service.records, aliases);
      return {
        id: `${key(service.name)}-${key(label)}`,
        service: service.name,
        field: label,
        value,
        status: value ? 'ready' : 'missing',
        severity: value ? 'ready' : 'blocker',
        recommendation: value ? 'Present in workbook' : `Add ${label} and confirm the accountable owner.`
      };
    });

    if (service.name === 'ADB') {
      const license = firstValue(service.records, ['License', 'License type', 'Descriptive Notes']);
      if (!license) {
        const item = findings.find((finding) => finding.field === 'License type');
        item.recommendation = 'Confirm BYOL or LICENSE_INCLUDED (default). For BYOL, also confirm edition and flexibility.';
      }
      const retention = findings.find((finding) => finding.field === 'Backup retention');
      if (retention && !retention.value) retention.recommendation = 'Confirm retention policy; use 60 days only after the customer accepts the default.';
    }
    return findings;
  }

  function validateWorkbook(workbook) {
    const tables = workbook.sheets.map((sheet) => ({ sheet, table: tableFromSheet(sheet) }));
    const records = tables.flatMap(({ table }) => table.records);
    if (!records.length) throw new Error('The workbook contains no tabular BOM rows to validate.');
    const services = detectedServices(records);
    const findings = services.flatMap(assessService);
    const readyCount = findings.filter((finding) => finding.status === 'ready').length;
    const missingCount = findings.length - readyCount;
    const score = findings.length ? Math.round((readyCount / findings.length) * 100) : 0;
    const profile = records.some((record) => record.values[key('SKU')] || record.values[key('List Price')])
      ? 'Pricing / residency BOM'
      : 'Infrastructure / PaaS BOM';
    return {
      fileName: workbook.fileName,
      fileSize: workbook.fileSize,
      profile,
      sheetCount: workbook.sheets.length,
      rowCount: records.length,
      sheetNames: workbook.sheets.map((sheet) => sheet.name),
      serviceNames: services.map((service) => service.name),
      serviceCount: services.length,
      score,
      readyCount,
      missingCount,
      totalCount: findings.length,
      status: missingCount ? 'Needs input' : 'Provisioning ready',
      findings
    };
  }

  function resultToCsv(result) {
    const quote = (value) => `"${String(value == null ? '' : value).replace(/"/g, '""')}"`;
    return [
      ['Service', 'Required field', 'Status', 'Workbook value', 'Recommendation'],
      ...result.findings.map((finding) => [finding.service, finding.field, finding.status, finding.value, finding.recommendation])
    ].map((row) => row.map(quote).join(',')).join('\r\n');
  }

  return { readWorkbook, validateWorkbook, resultToCsv };
});

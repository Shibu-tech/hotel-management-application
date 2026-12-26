import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (relPath) => fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

describe('Guest Maintenance & Supervisor Task/Escalation Workflows', () => {
  it('MaintenanceTab updates section 6 heading, removes permission helper subtitles, and offers 5 priorities', () => {
    const src = read('src/components/guest/MaintenanceTab.tsx');
    assert.match(src, /<GuestSectionHeader title="6\. Please select your preference" \/>/);
    assert.doesNotMatch(src, /Can our maintenance team enter your room if you are away\?/);
    assert.doesNotMatch(src, /Please select your suite entry preference/);
    assert.doesNotMatch(src, /Authorized engineering staff may enter with master key if you are away\./);
    assert.doesNotMatch(src, /Staff must contact your suite phone or mobile before entering\./);
    for (const label of ['Low', 'Normal', 'Urgent', 'Critical', 'VIP']) {
      assert.match(src, new RegExp(`label: '${label}'`));
    }
  });

  it('AssignTaskModal is minimal with issue, guest details, and scrollable fulfiller list', () => {
    const src = read('src/components/dispatcher/AssignTaskModal.tsx');
    assert.doesNotMatch(src, /MANUAL DISPATCH ASSIGNMENT/i);
    assert.doesNotMatch(src, /DEPARTMENT SCOPED REASSIGNMENT/i);
    assert.match(src, /Guest Details/);
    assert.match(src, /Select Task Fulfiller/);
    assert.match(src, /max-h-60 overflow-y-auto/);
  });

  it('FulfillerTasksTab removes revoke feature and adds completion message input', () => {
    const src = read('src/components/staff/fulfiller/FulfillerTasksTab.tsx');
    assert.doesNotMatch(src, /handleRevokeTask/);
    assert.doesNotMatch(src, />\s*Revoke\s*</);
    assert.match(src, /Completion Message/);
    assert.match(src, /SUBMIT_REVIEW/);
  });

  it('Auto-assign feature is completely removed from frontend store and dispatcher views', () => {
    const files = [
      'src/lib/store.tsx',
      'src/components/dispatcher/DispatcherQueueTab.tsx',
      'src/components/dispatcher/DispatcherOverviewTab.tsx',
      'src/components/dispatcher-supervisor/DispatcherSupervisorOverviewTab.tsx',
      'src/components/dispatcher-supervisor/UnifiedOperationsDesktop.tsx',
      'src/components/dispatcher/TaskDetailsDrawer.tsx',
    ];
    for (const f of files) {
      const src = read(f);
      assert.doesNotMatch(src, /autoAssignTask|autoAssignAllPending|Auto-Assign All Pending/i, `${f} still references auto-assign`);
    }
  });

  it('DispatcherQueueTab uses Assign/Review/Reassign and Mark Complete in queue, Escalate in detail modal, and removes ref codes/subtitle', () => {
    const src = read('src/components/dispatcher/DispatcherQueueTab.tsx');
    assert.match(src, /backdropFilter:\s*'blur\(4px\)'/);
    assert.match(src, /<span>Assign<\/span>/);
    assert.match(src, /<span>Review<\/span>/);
    assert.match(src, /<span>Reassign<\/span>/);
    assert.match(src, /<span>Mark Complete<\/span>/);
    assert.match(src, /Escalate to General Manager/);
    assert.match(src, /<span>Accept<\/span>/);
    assert.match(src, /<span>Reject<\/span>/);
    assert.doesNotMatch(src, /Assign requests manually, review completed work, and handle fulfiller blockers\./);
    assert.doesNotMatch(src, /Ref &amp; Priority/);
    assert.doesNotMatch(src, /Link Duplicate/);
  });

  it('DispatcherEscalationsTab shows For Me (Resolve/Escalate), From Me, Escalation Log (Resolved/Escalated), and removes subtitle/ref codes', () => {
    const src = read('src/components/dispatcher/DispatcherEscalationsTab.tsx');
    assert.match(src, /For Me/);
    assert.match(src, /From Me/);
    assert.match(src, /Escalation Log/);
    assert.match(src, /<span>Resolve<\/span>/);
    assert.match(src, /<span>Escalate<\/span>/);
    assert.match(src, />Resolved</);
    assert.match(src, />Escalated</);
    assert.doesNotMatch(src, /Resolve fulfiller blockers under/);
    assert.doesNotMatch(src, /\{esc\.taskRef\}/);
  });

  it('ExecutiveIncidentsTab and ExecutiveConsole consume escalated task escalations', () => {
    assert.match(read('src/components/executive/ExecutiveIncidentsTab.tsx'), /fetchTaskEscalations/);
    assert.match(read('src/components/executive/ExecutiveIncidentsTab.tsx'), /gmResolveTaskEscalation/);
    assert.match(read('src/components/executive/ExecutiveConsole.tsx'), /fetchTaskEscalations/);
  });
});

import React, { useState } from 'react';
import { Edit2, Play, Plus, Square, Trash2 } from 'lucide-react';
import { useSmartAttend } from '../../context/SmartAttendContext';
import { Subject } from '../../types/attendance';
import { EmptyStatePanel, ModalShell, StatusIndicator } from '../CommonUI';
import { SubjectFormModal } from './TeacherModals';

export function TeacherSubjectsView() {
  const {
    subjects,
    activeSession,
    createSubject,
    updateSubject,
    deleteSubject,
    toggleSubjectSignal,
  } = useSmartAttend();

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [deletingSubject, setDeletingSubject] = useState<Subject | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Course &amp; Subject Signals
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {subjects.length} configured subjects · Toggle classroom ESP32 BLE signals ON or OFF
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Add Subject</span>
        </button>
      </div>

      {subjects.length === 0 ? (
        <EmptyStatePanel
          title="No Subjects Configured"
          description="Add your academic subjects with schedule time, class, and section to broadcast attendance signals."
          actionLabel="Add Subject"
          onAction={() => setShowAddModal(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {subjects.map((sub) => {
            const isBroadcasting =
              activeSession?.subjectId === sub.id || sub.isSignalBroadcasting;
            return (
              <div
                key={sub.id}
                className={`p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  isBroadcasting ? 'bg-emerald-50/40' : 'bg-white'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-blue-900">{sub.code}</span>
                    <h2 className="text-base font-bold text-slate-900">{sub.name}</h2>
                    <StatusIndicator status={isBroadcasting ? 'ACTIVE' : 'STANDBY'} />
                  </div>
                  <p className="text-xs text-slate-600">
                    <span>
                      {sub.className} ({sub.section})
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">{sub.scheduleTime}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{sub.roomNumber}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    <span className="font-mono">Signal ID: {sub.defaultSignalName}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{sub.requireBiometric ? 'Biometric Required' : 'Proximity Only'}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between lg:justify-end gap-2 w-full lg:w-auto pt-2 border-t border-slate-100 lg:border-0 lg:pt-0 shrink-0">
                  <button
                    type="button"
                    onClick={() => toggleSubjectSignal(sub)}
                    aria-label={
                      isBroadcasting
                        ? `Turn OFF Signal for ${sub.code}`
                        : `Turn ON Signal for ${sub.code}`
                    }
                    className={`flex-1 lg:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 lg:py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isBroadcasting
                        ? 'bg-red-600 hover:bg-red-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {isBroadcasting ? (
                      <>
                        <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Turn OFF Signal</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Turn ON Signal</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingSubject(sub)}
                      aria-label={`Edit subject ${sub.code}`}
                      className="p-2.5 text-slate-600 hover:text-blue-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeletingSubject(sub)}
                      aria-label={`Delete subject ${sub.code}`}
                      className="p-2.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SubjectFormModal
        isOpen={showAddModal || editingSubject !== null}
        initialSubject={editingSubject}
        onClose={() => {
          setShowAddModal(false);
          setEditingSubject(null);
        }}
        onSave={(data) => {
          if (editingSubject) {
            updateSubject({
              ...editingSubject,
              ...data,
            });
          } else {
            createSubject(data);
          }
        }}
      />

      <ModalShell
        isOpen={deletingSubject !== null}
        title="Delete Subject"
        subtitle="Confirm removal of this subject from your course schedule."
        onClose={() => setDeletingSubject(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to delete{' '}
            <strong>
              {deletingSubject?.code} ({deletingSubject?.name})
            </strong>
            ?
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setDeletingSubject(null)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (deletingSubject) deleteSubject(deletingSubject.id);
                setDeletingSubject(null);
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
            >
              Delete Subject
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}

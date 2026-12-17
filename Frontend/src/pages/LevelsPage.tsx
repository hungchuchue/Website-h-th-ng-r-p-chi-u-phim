import type { Dispatch, DragEvent, FormEvent, SetStateAction } from 'react';
import { useState } from 'react';
import { LevelRowItem } from '../components/EntityRows';
import { FormActions } from '../components/FormActions';
import { EmptyState, Panel } from '../components/Panel';
import type { LevelRow } from '../lib/types';
import { blankLevel, moveId, type LevelForm } from '../utils/cms';

export function LevelsPage({
  levels,
  selectedLevelId,
  levelForm,
  loading,
  saving,
  roadmapMode = false,
  onSelectLevel,
  onLevelFormChange,
  onSaveLevel,
  onReorderLevels,
  onDeleteLevel,
}: {
  levels: LevelRow[];
  selectedLevelId: number | null;
  levelForm: LevelForm;
  loading: boolean;
  saving: boolean;
  roadmapMode?: boolean;
  onSelectLevel: (id: number) => void;
  onLevelFormChange: Dispatch<SetStateAction<LevelForm>>;
  onSaveLevel: (event: FormEvent) => void;
  onReorderLevels: (ids: number[]) => void;
  onDeleteLevel: (id: number) => void;
}) {
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);

  function dragProps(levelId: number) {
    return {
      isDragging: draggedId === levelId,
      isDropTarget: dropTargetId === levelId && draggedId !== levelId,
      onDragStart: (event: DragEvent<HTMLElement>) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(levelId));
        setDraggedId(levelId);
      },
      onDragOver: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setDropTargetId(levelId);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        event.preventDefault();
        const sourceId = Number(event.dataTransfer.getData('text/plain') || draggedId);
        setDraggedId(null);
        setDropTargetId(null);
        if (!Number.isFinite(sourceId) || sourceId === levelId) return;
        onReorderLevels(moveId(levels, sourceId, levelId));
      },
      onDragEnd: () => {
        setDraggedId(null);
        setDropTargetId(null);
      },
    };
  }

  return (
    <div className="page-grid levels-grid">
      <Panel
        title="Level library"
        subtitle={roadmapMode ? 'All ordered Roadmap stages' : 'Stages available in the current module'}
        count={levels.length}
        loading={loading}
      >
        <div className="table-list">
          {!loading && levels.map((level) => (
            <LevelRowItem
              key={level.id}
              level={level}
              selected={selectedLevelId === level.id}
              drag={dragProps(level.id)}
              showModule={roadmapMode}
              onSelect={() => onSelectLevel(level.id)}
              onEdit={() => onLevelFormChange({
                id: level.id,
                moduleType: level.module_type,
                name: level.name,
                description: level.description ?? '',
              })}
              onDelete={() => onDeleteLevel(level.id)}
            />
          ))}
          {!loading && !levels.length && (
            <EmptyState title="No levels yet" text="Create the first learning stage for this module." />
          )}
        </div>
      </Panel>

      <Panel
        title={levelForm.id ? 'Edit level' : 'New level'}
        subtitle={levelForm.id ? `Updating level #${levelForm.id}` : 'Add a stage to the learning path'}
        className="editor-panel"
      >
        <form className="editor-form" onSubmit={onSaveLevel}>
          <label>
            <span>Name <em>Required</em></span>
            <input
              value={levelForm.name}
              onChange={(event) => onLevelFormChange({ ...levelForm, name: event.target.value })}
              placeholder="e.g. Beginner"
              required
            />
          </label>
          <label>
            <span>Description</span>
            <textarea
              rows={5}
              value={levelForm.description}
              onChange={(event) => onLevelFormChange({ ...levelForm, description: event.target.value })}
              placeholder="What will learners practice at this stage?"
            />
          </label>
          <FormActions
            saving={saving}
            editing={Boolean(levelForm.id)}
            reset={() => onLevelFormChange(blankLevel)}
          />
        </form>
      </Panel>
    </div>
  );
}

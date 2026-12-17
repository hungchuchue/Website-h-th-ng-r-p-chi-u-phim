import { useState } from 'react';
import { CmsLayout } from './components/CmsLayout';
import { ConfirmDeleteDialog, SessionExpiredDialog } from './components/ModalDialog';
import { useCmsController } from './hooks/useCmsController';
import { ContentsPage } from './pages/ContentsPage';
import { LevelsPage } from './pages/LevelsPage';
import { LoginPage } from './pages/LoginPage';
import { LockscreenPage } from './pages/LockscreenPage';
import { TopicsPage } from './pages/TopicsPage';

export default function App() {
  const { state, actions } = useCmsController();
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  if (!state.token) {
    return (
      <>
        <LoginPage
          email={state.email}
          password={state.password}
          toast={state.toast}
          isLoading={state.busy.has('login')}
          onEmailChange={actions.setEmail}
          onPasswordChange={actions.setPassword}
          onSubmit={actions.submitLogin}
          onCloseToast={actions.clearToast}
        />
        <SessionExpiredDialog open={state.sessionExpired} onContinue={actions.closeSessionExpired} />
      </>
    );
  }

  return (
    <>
      <CmsLayout
        activePage={state.activePage}
        activeSection={state.activeSection}
        workspaceType={state.workspaceType}
        toast={state.toast}
        menuOpen={menuOpen}
        sidebarCollapsed={sidebarCollapsed}
        busyRefresh={state.activeSection === 'LOCK_SCREEN'
          ? state.busy.has('lockscreen-slots')
          : state.busy.has(state.activePage)}
        busyImport={state.busy.has('import-contents')}
        onPageChange={actions.setActivePage}
        onSectionChange={actions.setActiveSection}
        onToggleMenu={() => setMenuOpen((current) => !current)}
        onToggleSidebar={() => setSidebarCollapsed((current) => !current)}
        onCloseToast={actions.clearToast}
        onRefresh={actions.refreshCurrentPage}
        onImport={(file) => void actions.importContents(file)}
        onLogout={actions.logout}
      >
        {state.activeSection !== 'LOCK_SCREEN' && state.activePage === 'levels' && (
          <LevelsPage
            levels={state.levels}
            selectedLevelId={state.selectedLevelId}
            levelForm={state.levelForm}
            loading={state.busy.has('levels')}
            saving={state.busy.has('save-level')}
            roadmapMode={state.workspaceType === 'ROADMAP'}
            onSelectLevel={actions.setSelectedLevelId}
            onLevelFormChange={actions.setLevelForm}
            onSaveLevel={actions.saveLevel}
            onReorderLevels={(ids) => void actions.reorderLevels(ids)}
            onDeleteLevel={(id) => {
              const level = state.levels.find((item) => item.id === id);
              actions.requestDelete({ kind: 'level', id, label: level?.name ?? `Level #${id}` });
            }}
          />
        )}

        {state.activeSection !== 'LOCK_SCREEN' && state.activePage === 'topics' && (
          <TopicsPage
            moduleType={state.dataModuleType}
            levels={state.levels}
            topics={state.topics}
            selectedLevelId={state.selectedLevelId}
            selectedTopicId={state.selectedTopicId}
            topicForm={state.topicForm}
            loading={state.busy.has('topics')}
            saving={state.busy.has('save-topic')}
            roadmapMode={state.workspaceType === 'ROADMAP'}
            onSelectLevel={actions.setSelectedLevelId}
            onSelectTopic={actions.setSelectedTopicId}
            onTopicFormChange={actions.setTopicForm}
            onSaveTopic={actions.saveTopic}
            onReorderTopics={(ids) => void actions.reorderTopics(ids)}
            onDeleteTopic={(id) => {
              const topic = state.topics.find((item) => item.id === id);
              actions.requestDelete({ kind: 'topic', id, label: topic?.name ?? `Topic #${id}` });
            }}
          />
        )}

        {state.activeSection !== 'LOCK_SCREEN' && state.activePage === 'contents' && (
          <ContentsPage
            moduleType={state.dataModuleType}
            levels={state.levels}
            topics={state.topics}
            contents={state.contents}
            selectedLevelId={state.selectedLevelId}
            selectedTopicId={state.selectedTopicId}
            selectedTopicName={state.selectedTopic?.name ?? ''}
            contentForm={state.contentForm}
            loading={state.busy.has('contents')}
            saving={state.busy.has('save-content')}
            translating={state.busy.has('translate-content')}
            roadmapMode={state.workspaceType === 'ROADMAP'}
            onSelectLevel={actions.setSelectedLevelId}
            onSelectTopic={actions.setSelectedTopicId}
            onContentFormChange={actions.setContentForm}
            onSaveContent={actions.saveContent}
            onTranslateContent={actions.translateContent}
            onReorderContents={(ids) => void actions.reorderContents(ids)}
            onDeleteContent={(id) => {
              const content = state.contents.find((item) => item.id === id);
              const label = content?.content_text
                ? content.content_text.slice(0, 72)
                : `Content #${id}`;
              actions.requestDelete({ kind: 'content', id, label });
            }}
          />
        )}

        {state.activeSection === 'LOCK_SCREEN' && (
          <LockscreenPage
            slots={state.lockscreenSlots}
            form={state.lockscreenSlotForm}
            editorOpen={state.lockscreenEditorOpen}
            loading={state.busy.has('lockscreen-slots')}
            saving={state.busy.has('save-lockscreen-slot')}
            onFormChange={actions.setLockscreenSlotForm}
            onCreate={actions.openCreateLockscreenSlot}
            onEdit={actions.openEditLockscreenSlot}
            onClose={actions.closeLockscreenSlotEditor}
            onSave={actions.saveLockscreenSlot}
            onToggle={(slot) => void actions.toggleLockscreenSlot(slot)}
            onDelete={(slot) => actions.requestDelete({
              kind: 'lockscreen-slot',
              id: slot.id,
              label: `${slot.slot_time} UTC — ${slot.content_type === 'popup' ? slot.title : 'Roadmap Quiz'}`,
            })}
          />
        )}
      </CmsLayout>
      <ConfirmDeleteDialog
        target={state.deleteTarget}
        deleting={state.busy.has('delete')}
        onCancel={actions.cancelDelete}
        onConfirm={() => void actions.confirmDelete()}
      />
    </>
  );
}

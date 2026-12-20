<script lang="ts">
  import X from 'lucide-svelte/icons/x';
  import { fadeSoft, popSoft } from '$lib/motion';
  import { focusTrap } from '$lib/focusTrap';
  import { store } from '$lib/store.svelte';
  import type { Folder, Group } from '$lib/types';

  interface Props {
    open: boolean;
    mode: 'group' | 'folder';
    editingGroup: Group | null;
    editingFolder: Folder | null;
    onClose: () => void;
  }

  let { open, mode, editingGroup, editingFolder, onClose }: Props = $props();

  let name = $state('');
  let inputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (open) {
      if (mode === 'folder') {
        name = editingFolder ? editingFolder.name : '';
      } else {
        name = editingGroup ? editingGroup.name : '';
      }
      queueMicrotask(() => inputEl?.focus());
    }
  });

  function handleSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    if (mode === 'folder' && editingFolder) {
      store.renameFolder(editingFolder.id, name);
    } else if (editingGroup) {
      store.renameGroup(editingGroup.id, name);
    } else {
      store.addGroup(name);
    }
    onClose();
  }
</script>

{#if open}
  <div
    class="modal-backdrop"
    role="presentation"
    transition:fadeSoft={{ duration: 220 }}
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div
      class="modal-card group-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-modal-title"
      use:focusTrap
      transition:popSoft={{ duration: 240, y: -4, scale: 0.97 }}
    >
      <div class="modal-header">
        <h2 id="group-modal-title" class="modal-title">
          {mode === 'folder'
            ? '重命名文件夹'
            : editingGroup
              ? '重命名分组'
              : '新建分组'}
        </h2>
        <button type="button" class="btn btn-ghost close-btn" onclick={onClose} aria-label="关闭">
          <X size={16} strokeWidth={1.75} />
        </button>
      </div>

      <form onsubmit={handleSubmit}>
        <div class="field">
          <label class="field-label" for="grp-name">
            {mode === 'folder' ? '文件夹名称' : '分组名称'}
          </label>
          <input
            bind:this={inputEl}
            id="grp-name"
            class="field-input"
            type="text"
            placeholder={mode === 'folder' ? '例如：常用开发' : '例如：效率工具'}
            maxlength="24"
            bind:value={name}
            required
          />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" onclick={onClose}>取消</button>
          <button type="submit" class="btn btn-primary">
            {mode === 'folder' || editingGroup ? '保存' : '创建'}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  .group-modal {
    max-width: 380px;
  }

  .close-btn {
    width: 30px;
    height: 30px;
    padding: 0;
  }
</style>

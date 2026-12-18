<template>
  <component
    :is="embedded ? 'div' : NDrawer"
    :class="{ 'analysis-settings-embedded': embedded }"
    :show="show"
    :width="520"
    style="max-width: 100%"
    placement="right"
    :to="embedded ? undefined : '.member-analysis-page'"
    @update:show="requestClose"
    @after-enter="focusRequestedSection"
  >
    <component
      :is="embedded ? 'div' : NDrawerContent"
      :title="uiText('settingsTitle')"
      closable
      :class="{ 'analysis-settings-embedded-content': embedded }"
    >
      <component :is="embedded ? NScrollbar : 'div'" class="settings-scroll">
        <div class="member-analysis-settings">
          <div
            v-if="saveError || confirmDiscard"
            ref="feedback"
            tabindex="-1"
            class="settings-feedback"
          >
            <NAlert v-if="saveError" type="error" role="alert">{{ saveError }}</NAlert>
            <NAlert v-if="confirmDiscard" type="warning" class="settings-discard-warning">
              <div class="settings-discard-content">
                <span class="settings-discard-message">{{ uiText('discard') }}</span>
                <div class="settings-discard-actions">
                  <NButton size="small" @click="discard">{{ uiText('discardConfirm') }}</NButton>
                  <NButton size="small" @click="confirmDiscard = false">{{
                    uiText('keepEditing')
                  }}</NButton>
                </div>
              </div>
            </NAlert>
          </div>
          <SettingsSection :title="uiText('shellTitle')">
            <SettingsRow :label="uiText('settingsEnableAnalysis')">
              <NSwitch
                size="small"
                v-model:value="draft.enabled"
                :aria-label="uiText('settingsEnableAnalysis')"
              />
            </SettingsRow>
          </SettingsSection>

          <SettingsSection>
            <template #header>
              <h3
                ref="collectionHeading"
                tabindex="-1"
                class="settings-section-title settings-heading"
              >
                {{ uiText('settingsCollectionScope') }}
              </h3>
            </template>
            <SettingsRow :label="uiText('collectionCount')">
              <div class="member-analysis-settings__field" data-validation-key="historyDepth">
                <NSelect
                  size="small"
                  :status="fieldError('historyDepth') ? 'error' : undefined"
                  :aria-label="uiText('collectionCount')"
                  v-model:value="draft.historyDepth"
                  :options="historyOptions"
                  :aria-invalid="Boolean(fieldError('historyDepth'))"
                  :aria-describedby="
                    fieldError('historyDepth') ? errorId('historyDepth') : undefined
                  "
                  @blur="touch('historyDepth')"
                />
                <p
                  v-if="fieldError('historyDepth')"
                  :id="errorId('historyDepth')"
                  class="settings-field-error"
                >
                  {{ fieldError('historyDepth') }}
                </p>
              </div>
            </SettingsRow>
            <SettingsRow :label="uiText('historyQueryLimit')">
              <div class="member-analysis-settings__field" data-validation-key="scanLimitPerMember">
                <NInputNumber
                  size="small"
                  :status="fieldError('scanLimitPerMember') ? 'error' : undefined"
                  v-model:value="draft.scanLimitPerMember"
                  :input-props="
                    validationInputProps('scanLimitPerMember', uiText('historyQueryLimit'))
                  "
                  @blur="touch('scanLimitPerMember')"
                  :min="100"
                  :max="5000"
                  :step="100"
                />
                <p
                  v-if="fieldError('scanLimitPerMember')"
                  :id="errorId('scanLimitPerMember')"
                  class="settings-field-error"
                >
                  {{ fieldError('scanLimitPerMember') }}
                </p>
              </div>
            </SettingsRow>
            <SettingsRow :label="uiText('settingsMatchMode')">
              <div class="member-analysis-settings__field" data-validation-key="historyTag">
                <NSelect
                  size="small"
                  :status="fieldError('historyTag') ? 'error' : undefined"
                  v-model:value="draft.historyTag"
                  :options="historyTagOptions"
                  :aria-label="uiText('settingsMatchMode')"
                  :aria-invalid="Boolean(fieldError('historyTag'))"
                  :aria-describedby="fieldError('historyTag') ? errorId('historyTag') : undefined"
                  @blur="touch('historyTag')"
                />
                <p
                  v-if="fieldError('historyTag')"
                  :id="errorId('historyTag')"
                  class="settings-field-error"
                >
                  {{ fieldError('historyTag') }}
                </p>
              </div>
            </SettingsRow>
          </SettingsSection>

          <SettingsSection :title="uiText('settingsStorageAndReference')">
            <SettingsRow :label="uiText('settingsStorageLimit')">
              <div class="member-analysis-settings__field" data-validation-key="storageLimitGiB">
                <NInputNumber
                  size="small"
                  :status="fieldError('storageLimitGiB') ? 'error' : undefined"
                  v-model:value="draft.storageLimitGiB"
                  :min="1"
                  :max="1000"
                  :input-props="
                    validationInputProps('storageLimitGiB', uiText('settingsStorageLimit'))
                  "
                  @blur="touch('storageLimitGiB')"
                />
                <p
                  v-if="fieldError('storageLimitGiB')"
                  :id="errorId('storageLimitGiB')"
                  class="settings-field-error"
                >
                  {{ fieldError('storageLimitGiB') }}
                </p>
              </div>
            </SettingsRow>
            <SettingsRow
              :label="uiText('settingsPublicReference')"
              :label-description="uiText('publicReferenceHelp')"
            >
              <NSwitch
                size="small"
                v-model:value="draft.opggEnabled"
                :aria-label="uiText('settingsPublicReference')"
              />
            </SettingsRow>
          </SettingsSection>

          <SettingsSection :title="uiText('experimentalPredictionGroup')">
            <SettingsRow>
              <template #label
                ><span id="experimental-prediction-label">{{
                  uiText('experimentalPredictionLabel')
                }}</span></template
              >
              <NSwitch
                size="small"
                v-model:value="draft.experimentalPredictionEnabled"
                aria-labelledby="experimental-prediction-label"
                :disabled="saving"
              />
            </SettingsRow>
            <SettingsRow>
              <template #label
                ><span id="experimental-lp-trend-label">{{
                  uiText('lpTrendSettingLabel')
                }}</span></template
              >
              <NSwitch
                size="small"
                v-model:value="draft.experimentalLpTrendEnabled"
                aria-labelledby="experimental-lp-trend-label"
                :disabled="saving"
              />
            </SettingsRow>
            <SettingsRow>
              <template #label
                ><span id="experimental-version-trend-label">{{
                  uiText('versionTrendSettingLabel')
                }}</span></template
              >
              <NSwitch
                size="small"
                v-model:value="draft.experimentalVersionTrendEnabled"
                aria-labelledby="experimental-version-trend-label"
                :disabled="saving"
              />
            </SettingsRow>
          </SettingsSection>

          <section ref="memberList" tabindex="-1" data-validation-key="members">
            <SettingsSection>
              <template #header>
                <div class="settings-member-header">
                  <h3 class="settings-section-title settings-heading">
                    {{ uiText('settingsMemberList') }}
                  </h3>
                  <NButton
                    size="small"
                    :disabled="
                      sortingLocked || Boolean(draggedMember) || draft.members.length >= 20
                    "
                    @click="addMember"
                    >{{ uiText('settingsAddMember') }}</NButton
                  >
                </div>
              </template>
              <div class="settings-section-content">
                <div class="member-import" @dragover="allowImportDrop" @drop="dropImportFile">
                  <NInput
                    size="small"
                    v-model:value="importServerId"
                    :disabled="sortingLocked"
                    :input-props="{ 'aria-label': uiText('memberImportServer') }"
                    :placeholder="uiText('memberImportServer')"
                  />
                  <NInput
                    size="small"
                    v-model:value="importText"
                    type="textarea"
                    :disabled="sortingLocked"
                    :input-props="{ 'aria-label': uiText('memberImportInput') }"
                    :placeholder="uiText('memberImportInput')"
                    :autosize="{ minRows: 2, maxRows: 6 }"
                  />
                  <div class="member-import-actions">
                    <NButton
                      size="small"
                      :disabled="sortingLocked || Boolean(draggedMember) || !importText.trim()"
                      @click="importMembers(importText)"
                      >{{ uiText('memberImportReplace') }}</NButton
                    >
                    <NButton
                      size="small"
                      :disabled="sortingLocked || Boolean(draggedMember) || !draft.members.length"
                      @click="exportMembers"
                      >{{ uiText('memberExport') }}</NButton
                    >
                  </div>
                  <p
                    v-if="importFeedback"
                    :class="
                      importFailed
                        ? 'settings-field-error'
                        : 'member-analysis-settings__description'
                    "
                    role="status"
                  >
                    {{ importFeedback }}
                  </p>
                </div>
                <p
                  v-if="draft.enabled && draft.members.length < 5"
                  class="settings-field-error"
                  role="status"
                >
                  {{ uiText('settingsMemberCount', { count: draft.members.length }) }}
                </p>
                <div
                  v-if="!draft.enabled && !draft.members.length"
                  class="member-analysis-settings__empty"
                >
                  {{ uiText('membersRequired') }}
                </div>
                <span class="sr-only" role="status">{{ memberOrderFeedback }}</span>
                <span :id="`${formId}-member-order-help`" class="sr-only">
                  {{ uiText('settingsReorderHelp') }}
                </span>
                <TransitionGroup
                  name="member-order"
                  tag="div"
                  class="member-order-list"
                  @dragenter.capture="allowMemberDrop"
                  @dragenter="allowMemberDrop"
                  @dragover.capture="allowMemberDrop"
                  @dragover="dragOverMemberList"
                  @drop="dropMember($event)"
                >
                  <div
                    v-for="(member, index) in displayedMembers"
                    :key="memberRowKey(member)"
                    :data-member-row="memberRowKey(member)"
                    class="member-analysis-member"
                    :class="{
                      'member-drop-target': dropTarget === member,
                      'member-drop-after': dropTarget === member && dropAfter
                    }"
                    role="group"
                    :aria-label="
                      uiText('settingsMemberRow', {
                        position: index + 1,
                        member: member.gameName + '#' + member.tagLine
                      })
                    "
                    @dragover="dragOverMember($event, member)"
                    @drop="dropMember($event, member)"
                    @keydown.esc="cancelMemberDrag($event)"
                  >
                    <button
                      type="button"
                      class="member-drag-handle"
                      :draggable="!sortingLocked"
                      :disabled="sortingLocked"
                      :aria-label="
                        uiText('settingsReorderMember', {
                          member: member.gameName + '#' + member.tagLine
                        })
                      "
                      :aria-describedby="`${formId}-member-order-help`"
                      @dragstart="startMemberDrag($event, member)"
                      @dragend="cancelMemberDrag()"
                      @keydown="moveMemberByKey($event, member)"
                    >
                      <NIcon :size="16"><DragHandleIcon /></NIcon>
                    </button>
                    <div
                      v-for="field in memberFields"
                      :key="field.key"
                      :data-validation-key="memberKey(draft.members.indexOf(member), field.key)"
                      class="member-input-field"
                    >
                      <NInput
                        size="small"
                        :value="member[field.key]"
                        @update:value="updateMemberField(member, field.key, $event)"
                        :input-props="
                          memberInputProps(
                            member,
                            draft.members.indexOf(member),
                            field.key,
                            field.label
                          )
                        "
                        :placeholder="field.placeholder"
                        :status="
                          fieldError(memberKey(draft.members.indexOf(member), field.key))
                            ? 'error'
                            : undefined
                        "
                        @blur="touch(memberKey(draft.members.indexOf(member), field.key))"
                      />
                      <p
                        v-if="fieldError(memberKey(draft.members.indexOf(member), field.key))"
                        :id="errorId(memberKey(draft.members.indexOf(member), field.key))"
                        class="settings-field-error"
                      >
                        {{ fieldError(memberKey(draft.members.indexOf(member), field.key)) }}
                      </p>
                    </div>
                    <div class="member-order-actions">
                      <NButton
                        size="small"
                        quaternary
                        type="error"
                        :disabled="sortingLocked"
                        :aria-disabled="sortingLocked || Boolean(draggedMember)"
                        :aria-label="
                          uiText('settingsDeleteMember', {
                            member: member.gameName + '#' + member.tagLine
                          })
                        "
                        @click="removeMember(draft.members.indexOf(member))"
                        >{{ uiText('settingsRemove') }}</NButton
                      >
                    </div>
                    <div class="member-alternate-accounts">
                      <div
                        v-for="(account, accountIndex) in member.alternateAccounts"
                        :key="alternateRowKey(account)"
                        class="member-alternate-account"
                      >
                        <div
                          v-for="field in alternateFields"
                          :key="field.key"
                          :data-validation-key="
                            alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                          "
                          class="member-input-field"
                        >
                          <NInput
                            size="small"
                            :value="account[field.key]"
                            :disabled="sortingLocked || Boolean(draggedMember)"
                            :placeholder="uiText(field.placeholder)"
                            :input-props="
                              alternateInputProps(
                                account,
                                draft.members.indexOf(member),
                                accountIndex,
                                field.key,
                                uiText(field.label)
                              )
                            "
                            :status="
                              fieldError(
                                alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                              )
                                ? 'error'
                                : undefined
                            "
                            @update:value="updateAlternateField(account, field.key, $event)"
                            @blur="
                              touch(
                                alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                              )
                            "
                          />
                          <p
                            v-if="
                              fieldError(
                                alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                              )
                            "
                            :id="
                              errorId(
                                alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                              )
                            "
                            class="settings-field-error"
                          >
                            {{
                              fieldError(
                                alternateKey(draft.members.indexOf(member), accountIndex, field.key)
                              )
                            }}
                          </p>
                        </div>
                        <NButton
                          size="small"
                          quaternary
                          type="error"
                          :disabled="sortingLocked || Boolean(draggedMember)"
                          :aria-label="
                            uiText('settingsAlternateRemoveLabel', {
                              account: account.gameName + '#' + account.tagLine
                            })
                          "
                          @click="removeAlternateAccount(member, accountIndex)"
                          >{{ uiText('settingsAlternateRemove') }}</NButton
                        >
                      </div>
                      <NButton
                        size="small"
                        quaternary
                        class="member-add-alternate"
                        :disabled="
                          sortingLocked ||
                          Boolean(draggedMember) ||
                          (member.alternateAccounts?.length ?? 0) >=
                            MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS
                        "
                        :aria-label="
                          uiText('settingsAlternateAddLabel', {
                            member: member.gameName + '#' + member.tagLine
                          })
                        "
                        @click="addAlternateAccount(member)"
                        >{{ uiText('settingsAlternateAdd') }}</NButton
                      >
                    </div>
                  </div>
                </TransitionGroup>
              </div>
            </SettingsSection>
          </section>

          <SettingsSection :title="uiText('settingsCleanup')">
            <SettingsRow :label="uiText('settingsRawHistory')">
              <template #labelDescription>
                {{
                  uiText('settingsCleanupHelp', {
                    used: formatBytes(storageStatus?.totalBytes ?? 0),
                    limit: formatBytes(
                      storageStatus?.limitBytes ?? (draft.storageLimitGiB ?? 0) * 1024 ** 3
                    )
                  })
                }}
              </template>
              <NButton size="small" :loading="cleaning" @click="$emit('preview-cleanup')">
                {{ uiText('settingsCleanupPreview') }}
              </NButton>
            </SettingsRow>
            <div
              v-if="cleanupError || cleanupPreview"
              class="settings-section-content settings-feedback"
            >
              <NAlert v-if="cleanupError" type="error">{{ cleanupError }}</NAlert>
              <div
                v-if="cleanupPreview"
                ref="cleanupConfirmation"
                tabindex="-1"
                class="settings-feedback"
              >
                <NAlert type="warning" :title="uiText('confirmCleanupTitle')">
                  {{
                    uiText('settingsCleanupSummary', {
                      count: cleanupPreview.gameCount,
                      size: formatBytes(cleanupPreview.reclaimableBytes)
                    })
                  }}
                  <NButton
                    class="member-analysis-storage__confirm"
                    size="small"
                    type="error"
                    :loading="cleaning"
                    @click="$emit('confirm-cleanup', cleanupPreview.previewId)"
                  >
                    {{ uiText('settingsCleanupConfirm') }}
                  </NButton>
                </NAlert>
              </div>
            </div>
          </SettingsSection>
        </div>
      </component>
      <div class="analysis-settings-footer">
        <div class="settings-footer">
          <div v-if="!valid" class="settings-validation-summary">
            <span role="status">{{
              uiText('settingsIssueCount', { count: validationIssues.length })
            }}</span>
            <NButton size="small" quaternary @click="showIssues()">{{
              uiText('settingsShowIssues')
            }}</NButton>
          </div>
          <NButton
            size="small"
            type="primary"
            :loading="saving"
            :disabled="!valid"
            @click="saveDraft"
            >{{ uiText('settingsSave') }}</NButton
          >
        </div>
      </div>
    </component>
  </component>
</template>

<script setup lang="ts">
import {
  NAlert,
  NButton,
  NDrawer,
  NDrawerContent,
  NScrollbar,
  NInput,
  NInputNumber,
  NIcon,
  NSelect,
  NSwitch,
  useThemeVars
} from 'naive-ui'
import { ReOrderDotsVertical20Regular as DragHandleIcon } from '@vicons/fluent'
import { uiText } from './ui-text'
import { computed, nextTick, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'

import SettingsRow from '@renderer-shared/components/SettingsRow.vue'
import SettingsSection from '@renderer-shared/components/SettingsSection.vue'
import { ALL_SGPTAG_VALUE, useSgpTagOptions } from '@renderer-shared/composables/useSgpTagOptions'

import type {
  MemberAnalysisCleanupPreview,
  MemberAnalysisSettings,
  MemberAnalysisStorageStatus
} from '@shared/shards/member-analysis'

import {
  MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS,
  MemberAnalysisSettingsSchema
} from '@shared/shards/member-analysis'

import { parseRiotId } from './riot-id'
import {
  MEMBER_IMPORT_MAX_BYTES,
  MemberImportError,
  downloadMemberExport,
  parseMemberImport
} from './member-import'

type Member = MemberAnalysisSettings['members'][number]
type AlternateAccount = NonNullable<Member['alternateAccounts']>[number]
type AlternateField = keyof AlternateAccount

const props = defineProps<{
  show: boolean
  embedded?: boolean
  focusSection?: 'collection' | 'members' | null
  settings: MemberAnalysisSettings
  saving: boolean
  storageStatus: MemberAnalysisStorageStatus | null
  cleanupPreview: MemberAnalysisCleanupPreview | null
  cleaning: boolean
  saveError?: string
  cleanupError?: string
}>()
const emit = defineEmits<{
  'update:show': [value: boolean]
  save: [value: MemberAnalysisSettings, complete: (saved: MemberAnalysisSettings | null) => void]
  'preview-cleanup': []
  'confirm-cleanup': [previewId: string]
}>()

function cloneSettings(settings: MemberAnalysisSettings): MemberAnalysisSettings {
  return {
    enabled: settings.enabled,
    members: settings.members.map(({ alternateAccounts, ...member }) => ({
      ...member,
      ...(alternateAccounts?.length
        ? { alternateAccounts: alternateAccounts.map((account) => ({ ...account })) }
        : {})
    })),
    historyDepth: settings.historyDepth,
    scanLimitPerMember: settings.scanLimitPerMember,
    historyTag: settings.historyTag,
    storageLimitGiB: settings.storageLimitGiB,
    opggEnabled: settings.opggEnabled,
    experimentalPredictionEnabled: settings.experimentalPredictionEnabled ?? false,
    experimentalLpTrendEnabled: settings.experimentalLpTrendEnabled ?? false,
    experimentalVersionTrendEnabled: settings.experimentalVersionTrendEnabled ?? false
  }
}

type SettingsDraft = Omit<MemberAnalysisSettings, 'scanLimitPerMember' | 'storageLimitGiB'> & {
  scanLimitPerMember: number | null
  storageLimitGiB: number | null
}
const draft = reactive<SettingsDraft>(cloneSettings(props.settings))
const baseline = ref(cloneSettings(props.settings))
const dirty = computed(() => JSON.stringify(draft) !== JSON.stringify(baseline.value))
const pendingSave = ref<symbol | null>(null)
watch(
  () => props.settings,
  (settings) => {
    if (dirty.value || pendingSave.value) return
    baseline.value = cloneSettings(settings)
    Object.assign(draft, cloneSettings(settings))
  },
  { deep: true }
)
onBeforeUnmount(() => {
  pendingSave.value = null
})
function saveDraft() {
  if (props.saving || pendingSave.value) return
  const parsed = MemberAnalysisSettingsSchema.safeParse(draft)
  if (!parsed.success || !valid.value) {
    void showIssues()
    return
  }
  const submittedDraft = JSON.stringify(draft)
  const token = Symbol('settings-save')
  pendingSave.value = token
  emit('save', cloneSettings(parsed.data), (saved) => {
    if (pendingSave.value !== token) return
    pendingSave.value = null
    if (!saved) return
    baseline.value = cloneSettings(saved)
    // The response acknowledges only the submitted revision, never newer input.
    if (JSON.stringify(draft) !== submittedDraft) return
    Object.assign(draft, cloneSettings(saved))
    if (!props.embedded) emit('update:show', false)
  })
}
const confirmDiscard = ref(false)
const feedback = ref<HTMLElement | null>(null)
const cleanupConfirmation = ref<HTMLElement | null>(null)
watch(
  () => props.cleanupPreview,
  async (preview) => {
    if (!preview || !props.show) return
    await nextTick()
    cleanupConfirmation.value?.scrollIntoView({ block: 'nearest' })
    cleanupConfirmation.value?.focus({ preventScroll: true })
  }
)
watch([() => props.saveError, confirmDiscard], async ([error, discard]) => {
  if (!error && !discard) return
  await nextTick()
  feedback.value?.scrollIntoView({ block: 'start' })
  feedback.value?.focus({ preventScroll: true })
})
function requestClose(show: boolean) {
  if (show) {
    emit('update:show', true)
    return true
  }
  if (props.saving || pendingSave.value) return false
  if (dirty.value) {
    confirmDiscard.value = true
    return false
  }
  if (!props.embedded) emit('update:show', false)
  return true
}
defineExpose({ requestClose })
function discard() {
  pendingSave.value = null
  baseline.value = cloneSettings(props.settings)
  Object.assign(draft, cloneSettings(props.settings))
  confirmDiscard.value = false
  emit('update:show', false)
}
watch(
  () => props.show,
  (show) => {
    if (!show) pendingSave.value = null
    movedMember.value = null
    confirmDiscard.value = false
    touched.value.clear()
    revealIssues.value = false
  }
)
const themeVars = useThemeVars()
const formId = useId()
const touched = ref(new Set<string>())
const revealIssues = ref(false)
const collectionHeading = ref<HTMLElement | null>(null)
type MemberField = 'serverId' | 'gameName' | 'tagLine'
const memberFields = computed<{ key: MemberField; label: string; placeholder: string }[]>(() => [
  { key: 'serverId', label: uiText('settingsServerId'), placeholder: uiText('settingsServerId') },
  {
    key: 'gameName',
    label: uiText('settingsMemberName'),
    placeholder: uiText('settingsMemberRiotId')
  },
  { key: 'tagLine', label: 'Tag', placeholder: 'Tag' }
])
const memberKey = (index: number, field: MemberField) => 'member-' + index + '-' + field
const alternateFields = [
  { key: 'gameName', label: 'settingsAlternateName', placeholder: 'settingsMemberRiotId' },
  { key: 'tagLine', label: 'settingsAlternateTag', placeholder: 'settingsAlternateTag' }
] as const
const alternateKey = (member: number, account: number, field: AlternateField) =>
  `member-${member}-alternate-${account}-${field}`
const errorId = (key: string) => formId + '-error-' + key
const validationIssues = computed(() => {
  const issues: { key: string; message: string; immediate?: boolean }[] = []
  if (draft.enabled && draft.members.length < 5)
    issues.push({
      key: 'members',
      message: uiText('settingsMemberCount', { count: draft.members.length })
    })
  const parsed = MemberAnalysisSettingsSchema.safeParse(draft)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [field, index, memberField, accountIndex, accountField] = issue.path
      if (field === 'members' && typeof index === 'number' && memberField === 'alternateAccounts') {
        issues.push({
          key: alternateKey(
            index,
            typeof accountIndex === 'number' ? accountIndex : 0,
            accountField === 'tagLine' ? 'tagLine' : 'gameName'
          ),
          immediate: issue.code === 'custom',
          message: uiText(
            issue.code === 'custom'
              ? 'settingsAlternateDuplicate'
              : accountField === 'tagLine'
                ? 'settingsTagInvalid'
                : 'settingsNameInvalid'
          )
        })
        continue
      }
      const key =
        field === 'members' && typeof index === 'number' && memberField
          ? memberKey(index, memberField as MemberField)
          : String(field)
      const messageKey =
        field === 'members' && issue.code === 'custom'
          ? 'settingsAlternateDuplicate'
          : field === 'members' && memberField
            ? memberField === 'serverId'
              ? 'settingsServerInvalid'
              : memberField === 'gameName'
                ? 'settingsNameInvalid'
                : 'settingsTagInvalid'
            : field === 'scanLimitPerMember'
              ? 'settingsScanInteger'
              : field === 'storageLimitGiB'
                ? 'settingsStorageInvalid'
                : field === 'historyDepth'
                  ? 'settingsHistoryInvalid'
                  : field === 'historyTag'
                    ? 'settingsModeRequired'
                    : 'settingsFieldInvalid'
      if (!issues.some((existing) => existing.key === key))
        issues.push({ key, message: uiText(messageKey), immediate: issue.code === 'custom' })
    }
  }
  return issues
})
const valid = computed(() => validationIssues.value.length === 0)
function touch(key: string) {
  touched.value.add(key)
}
function fieldError(key: string) {
  const issue = validationIssues.value.find((issue) => issue.key === key)
  return issue && (issue.immediate || revealIssues.value || touched.value.has(key))
    ? issue.message
    : ''
}
function validationInputProps(key: string, label: string) {
  const error = fieldError(key)
  return {
    'aria-label': label,
    'aria-invalid': Boolean(error),
    'aria-describedby': error ? errorId(key) : undefined
  }
}
function memberInputProps(member: Member, index: number, field: MemberField, label: string) {
  return {
    ...validationInputProps(memberKey(index, field), label),
    ...(field === 'gameName' ? riotIdInputProps(member) : {})
  }
}
function alternateInputProps(
  account: AlternateAccount,
  memberIndex: number,
  accountIndex: number,
  field: AlternateField,
  label: string
) {
  return {
    ...validationInputProps(alternateKey(memberIndex, accountIndex, field), label),
    ...(field === 'gameName' ? riotIdInputProps(account) : {})
  }
}
async function showIssues(include: (key: string) => boolean = () => true) {
  revealIssues.value = true
  await nextTick()
  const key = validationIssues.value.find((issue) => include(issue.key))?.key
  if (!key) return
  const root = memberList.value?.closest('.member-analysis-settings')
  const field = root?.querySelector<HTMLElement>('[data-validation-key="' + key + '"]')
  field?.scrollIntoView({ block: 'center' })
  const control =
    field?.querySelector<HTMLElement>('input') ??
    field?.querySelector<HTMLElement>('button, [tabindex="0"]') ??
    field
  control?.focus({ preventScroll: true })
}
async function focusRequestedSection() {
  if (!props.show || !props.focusSection) return
  await nextTick()
  const target = props.focusSection === 'collection' ? collectionHeading.value : memberList.value
  target?.scrollIntoView({ block: 'start' })
  target?.focus({ preventScroll: true })
}
watch([() => props.focusSection, () => props.show], focusRequestedSection, { immediate: true })
const akariHistoryTagOptions = useSgpTagOptions()
const historyTagOptions = computed(() =>
  (akariHistoryTagOptions.value as any[])
    .map((group) =>
      group.type === 'group'
        ? {
            ...group,
            children: group.children
              ?.filter((option: { value?: unknown }) => option.value !== ALL_SGPTAG_VALUE)
              .map((option: { value?: unknown }) =>
                option.value === 'ranked' ? { ...option, label: uiText('rankedModes') } : option
              )
          }
        : group
    )
    .filter((group) => group.type !== 'group' || group.children?.length)
)
const historyOptions = computed<{ label: string; value: number | 'all' }[]>(() => [
  ...[20, 50, 100, 200, 500, 1000].map((value) => ({
    label: uiText('collectionRecent', { count: value }),
    value
  })),
  { label: uiText('collectionAll'), value: 'all' }
])
const memberList = ref<HTMLElement | null>(null)
// Draft-only keys follow the whole member object through edits and reordering.
// They are never persisted or used as player identities or historical slots.
const memberRowKeys = new WeakMap<Member, number>()
let nextMemberRowKey = 0
function memberRowKey(member: Member) {
  let key = memberRowKeys.get(member)
  if (key === undefined) {
    key = ++nextMemberRowKey
    memberRowKeys.set(member, key)
  }
  return key
}
const alternateRowKeys = new WeakMap<AlternateAccount, number>()
let nextAlternateRowKey = 0
function alternateRowKey(account: AlternateAccount) {
  let key = alternateRowKeys.get(account)
  if (key === undefined) {
    key = ++nextAlternateRowKey
    alternateRowKeys.set(account, key)
  }
  return key
}
const movedMember = ref<{ member: string; position: number } | null>(null)
const memberOrderFeedback = computed(() =>
  movedMember.value ? uiText('settingsMemberMoved', movedMember.value) : ''
)
const draggedMember = ref<Member | null>(null)
const dropTarget = ref<Member | null>(null)
const dropAfter = ref(false)
const dragOriginalOrder = ref<Member[] | null>(null)
const memberPreview = ref<Member[] | null>(null)
const displayedMembers = computed(() => memberPreview.value ?? draft.members)
const sortingLocked = computed(() => props.saving || pendingSave.value !== null)
const memberDragType = 'application/x-akari-member-order'
function cancelMemberDrag(event?: KeyboardEvent) {
  if (draggedMember.value && event) {
    event.preventDefault()
    event.stopPropagation()
  }
  draggedMember.value = null
  dropTarget.value = null
  memberPreview.value = null
  dragOriginalOrder.value = null
}
watch([() => props.show, sortingLocked], () => cancelMemberDrag(), { flush: 'sync' })
function startMemberDrag(event: DragEvent, member: Member) {
  if (sortingLocked.value || !event.dataTransfer || !draft.members.includes(member)) {
    event.preventDefault()
    return
  }
  draggedMember.value = member
  dragOriginalOrder.value = draft.members.slice()
  memberPreview.value = draft.members.slice()
  event.dataTransfer.effectAllowed = 'move'
  const row = (event.currentTarget as HTMLElement | null)?.closest('.member-analysis-member')
  if (row && row instanceof HTMLElement) {
    const bounds = row.getBoundingClientRect()
    event.dataTransfer.setDragImage(row, event.clientX - bounds.left, event.clientY - bounds.top)
  }
  // Only a draft-local opaque row key is put on the OS drag clipboard, never a Riot ID.
  event.dataTransfer.setData(memberDragType, String(memberRowKey(member)))
}
function allowMemberDrop(event: DragEvent) {
  if (sortingLocked.value || !draggedMember.value || !memberPreview.value) return false
  // Capture covers native inputs/SVG/controls and the gaps exposed during FLIP.
  // Accept only this drawer's active internal move, never external data or a locked save.
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  return true
}
function dragOverMember(event: DragEvent, member: Member) {
  if (!allowMemberDrop(event)) return
  const source = draggedMember.value
  const order = memberPreview.value
  if (!source || !order || member === source) return
  const preview = order.slice()
  const index = preview.indexOf(source)
  const target = preview.indexOf(member)
  if (index < 0 || target < 0) return
  const list = memberList.value?.querySelector<HTMLElement>('.member-order-list')
  const row = list?.querySelector<HTMLElement>(`[data-member-row="${memberRowKey(member)}"]`)
  if (row && list) {
    // offsetTop is the destination slot, unlike getBoundingClientRect during FLIP.
    // Crossing that stable midpoint prevents repeated dragovers reversing a preview.
    const center = list.getBoundingClientRect().top + row.offsetTop + row.offsetHeight / 2
    if (
      (index < target && event.clientY < center - 2) ||
      (index > target && event.clientY > center + 2)
    )
      return
  } else if (dropTarget.value === member) return
  dropTarget.value = member
  dropAfter.value = index < target
  preview.splice(index, 1)
  preview.splice(target, 0, source)
  // Only the keyed visual order changes while held. Cancel restores the untouched draft.
  memberPreview.value = preview
}
function dragOverMemberList(event: DragEvent) {
  if (!allowMemberDrop(event)) return
  const list = memberList.value?.querySelector<HTMLElement>('.member-order-list')
  if (!list) return
  const top = list.getBoundingClientRect().top
  const target =
    displayedMembers.value.find((member) => {
      const row = list.querySelector<HTMLElement>(`[data-member-row="${memberRowKey(member)}"]`)
      return row && event.clientY < top + row.offsetTop + row.offsetHeight
    }) ?? displayedMembers.value.at(-1)
  if (target) dragOverMember(event, target)
}
async function dropMember(event: DragEvent, member?: Member) {
  const source = draggedMember.value
  const order = memberPreview.value
  if (
    sortingLocked.value ||
    !source ||
    !order ||
    (member !== undefined && !order.includes(member)) ||
    !dragOriginalOrder.value?.every((entry, index) => draft.members[index] === entry) ||
    order.length !== draft.members.length ||
    event.dataTransfer?.getData(memberDragType) !== String(memberRowKey(source))
  ) {
    cancelMemberDrag()
    return
  }
  event.preventDefault()
  const target = order.indexOf(source)
  cancelMemberDrag()
  draft.members.splice(0, draft.members.length, ...order)
  touched.value.clear()
  movedMember.value = { member: source.gameName + '#' + source.tagLine, position: target + 1 }
  await focusMemberHandle(source)
}
function moveMemberByKey(event: KeyboardEvent, member: Member) {
  const index = draft.members.indexOf(member)
  const target =
    event.key === 'ArrowUp'
      ? index - 1
      : event.key === 'ArrowDown'
        ? index + 1
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? draft.members.length - 1
            : null
  if (target === null) return
  event.preventDefault()
  cancelMemberDrag()
  void moveMember(index, target)
}
async function moveMember(index: number, target: number) {
  if (
    props.saving ||
    pendingSave.value ||
    index < 0 ||
    index >= draft.members.length ||
    target < 0 ||
    target >= draft.members.length ||
    target === index
  )
    return
  const member = draft.members[index]
  draft.members.splice(index, 1)
  draft.members.splice(target, 0, member)
  touched.value.clear()
  movedMember.value = { member: member.gameName + '#' + member.tagLine, position: target + 1 }
  await focusMemberHandle(member)
}
async function focusMemberHandle(member: Member) {
  await nextTick()
  const row = memberList.value?.querySelector<HTMLElement>(
    `[data-member-row="${memberRowKey(member)}"]`
  )
  row?.querySelector<HTMLButtonElement>('.member-drag-handle')?.focus()
}
async function addMember() {
  if (sortingLocked.value || draggedMember.value || draft.members.length >= 20) return
  movedMember.value = null
  draft.members.push({ serverId: '', gameName: '', tagLine: '' })
  await nextTick()
  memberList.value
    ?.querySelector<HTMLInputElement>('.member-analysis-member:last-child input')
    ?.focus()
}
async function removeMember(index: number) {
  if (sortingLocked.value || draggedMember.value) return
  movedMember.value = null
  draft.members.splice(index, 1)
  touched.value.clear()
  await nextTick()
  const rows = memberList.value?.querySelectorAll('.member-analysis-member')
  rows?.[Math.min(index, rows.length - 1)]?.querySelector<HTMLInputElement>('input')?.focus()
}

async function addAlternateAccount(member: Member) {
  if (
    sortingLocked.value ||
    draggedMember.value ||
    (member.alternateAccounts?.length ?? 0) >= MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS
  )
    return
  member.alternateAccounts ??= []
  member.alternateAccounts.push({ gameName: '', tagLine: '' })
  const key = alternateKey(
    draft.members.indexOf(member),
    member.alternateAccounts.length - 1,
    'gameName'
  )
  await nextTick()
  memberList.value?.querySelector<HTMLInputElement>(`[data-validation-key="${key}"] input`)?.focus()
}

async function removeAlternateAccount(member: Member, index: number) {
  if (sortingLocked.value || draggedMember.value || !member.alternateAccounts) return
  member.alternateAccounts.splice(index, 1)
  if (!member.alternateAccounts.length) delete member.alternateAccounts
  await nextTick()
  const row = memberList.value?.querySelector<HTMLElement>(
    `[data-member-row="${memberRowKey(member)}"]`
  )
  const key = alternateKey(
    draft.members.indexOf(member),
    Math.min(index, (member.alternateAccounts?.length ?? 0) - 1),
    'gameName'
  )
  const target =
    row?.querySelector<HTMLInputElement>(`[data-validation-key="${key}"] input`) ??
    row?.querySelector<HTMLButtonElement>('.member-add-alternate')
  target?.focus()
}

const importText = ref('')
const importServerId = ref(props.settings.members[0]?.serverId ?? '')
const importFeedbackMessage = ref<{
  key: Parameters<typeof uiText>[0]
  values?: Record<string, unknown>
} | null>(null)
const importFeedback = computed(() =>
  importFeedbackMessage.value
    ? uiText(importFeedbackMessage.value.key, importFeedbackMessage.value.values)
    : ''
)
const importFailed = ref(false)
let importGeneration = 0
watch(
  () => props.show,
  () => {
    importGeneration++
    importText.value = ''
    importFeedbackMessage.value = null
    importServerId.value = draft.members[0]?.serverId ?? ''
  }
)
onBeforeUnmount(() => {
  importGeneration++
})
function importMembers(text: string) {
  if (sortingLocked.value || draggedMember.value) return
  try {
    const members = parseMemberImport(text, importServerId.value)
    draft.members = members
    touched.value.clear()
    revealIssues.value = false
    importFailed.value = false
    importFeedbackMessage.value = { key: 'memberImportSuccess', values: { count: members.length } }
  } catch (error) {
    importFailed.value = true
    const issue = error instanceof MemberImportError ? error.issue : 'file'
    const keys = {
      empty: 'memberImportErrorEmpty',
      json: 'memberImportErrorJson',
      shape: 'memberImportErrorShape',
      limit: 'memberImportErrorLimit',
      member: 'memberImportErrorMember',
      duplicate: 'memberImportErrorDuplicate',
      file: 'memberImportErrorFile'
    } as const
    importFeedbackMessage.value = {
      key: keys[issue],
      values: { row: error instanceof MemberImportError ? error.row : 0 }
    }
  }
}
// Exports the list as shown, saved or not; an incomplete row is pointed out like on save.
function exportMembers() {
  if (sortingLocked.value || draggedMember.value || !draft.members.length) return
  const parsed = MemberAnalysisSettingsSchema.shape.members.safeParse(draft.members)
  if (!parsed.success) {
    void showIssues((key) => key.startsWith('member-'))
    return
  }
  downloadMemberExport(parsed.data)
}
function allowImportDrop(event: DragEvent) {
  if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = sortingLocked.value ? 'none' : 'copy'
}
async function dropImportFile(event: DragEvent) {
  if (!Array.from(event.dataTransfer?.types ?? []).includes('Files')) return
  event.preventDefault()
  event.stopPropagation()
  if (sortingLocked.value || draggedMember.value) return
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (
    files.length !== 1 ||
    !/\.json$/i.test(files[0].name) ||
    files[0].size > MEMBER_IMPORT_MAX_BYTES
  ) {
    importFailed.value = true
    importFeedbackMessage.value = { key: 'memberImportErrorFile' }
    return
  }
  const generation = ++importGeneration
  try {
    const text = await files[0].text()
    if (generation !== importGeneration || !props.show) return
    importText.value = text
    importMembers(text)
  } catch {
    if (generation !== importGeneration) return
    importFailed.value = true
    importFeedbackMessage.value = { key: 'memberImportErrorFile' }
  }
}
function updateMemberField(member: Member, field: MemberField, value: string) {
  if (field === 'gameName') {
    const parsed = parseRiotId(value)
    if (parsed) {
      Object.assign(member, parsed)
      return
    }
  }
  member[field] = value
}

function updateAlternateField(account: AlternateAccount, field: AlternateField, value: string) {
  const parsed = field === 'gameName' ? parseRiotId(value) : null
  if (parsed) Object.assign(account, parsed)
  else account[field] = value
}

function riotIdInputProps(member: AlternateAccount) {
  return {
    onPaste: (event: ClipboardEvent) => {
      const parsed = parseRiotId(event.clipboardData?.getData('text/plain') ?? '')
      if (!parsed) return

      event.preventDefault()
      member.gameName = parsed.gameName
      member.tagLine = parsed.tagLine
    }
  }
}

function formatBytes(value: number) {
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KiB`
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MiB`
  return `${(value / 1024 ** 3).toFixed(2)} GiB`
}
</script>

<style scoped>
.member-import {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 16px;
}
.member-import > .n-input {
  width: 100%;
}
.member-import-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.member-analysis-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  container-type: inline-size;
}
.settings-heading {
  margin: 0;
}
.settings-member-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.settings-section-content {
  padding: 12px;
}
.member-analysis-settings__description,
.member-analysis-settings__empty {
  margin-top: 4px;
  color: color-mix(in srgb, var(--la-color-text-primary) 62%, transparent);
  font-size: 12px;
  line-height: 1.6;
}
.member-analysis-settings__field {
  display: flex;
  width: 160px;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.member-analysis-settings__field > :deep(.n-select),
.member-analysis-settings__field > :deep(.n-input-number) {
  width: 100%;
}
.member-analysis-member {
  position: relative;
  display: grid;
  align-items: center;
  box-sizing: border-box;
  min-height: 50px;
  grid-template-columns: 24px 84px minmax(120px, 1fr) 76px auto;
  gap: 8px;
  margin-top: 0;
}
.member-order-list {
  position: relative;
  margin-top: 8px;
}
.member-alternate-accounts {
  grid-column: 2 / -1;
  display: grid;
  gap: 6px;
  justify-items: start;
  min-width: 0;
}
.member-alternate-account {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(54px, 26%) auto;
  align-items: start;
  gap: 8px;
  width: 100%;
}
.member-analysis-storage__confirm {
  margin-top: 8px;
}
@container (max-width: 460px) {
  .member-analysis-member {
    grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1fr);
  }
  .member-input-field:nth-child(4) {
    grid-column: 2;
  }
  .member-order-actions {
    justify-content: flex-end;
  }
}
.member-analysis-member {
  padding: 8px 0;
  border-bottom: 0;
  box-shadow: inset 0 -1px rgb(var(--la-card-border-rgb) / 0.16);
}
.member-order-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.member-order-actions :deep(.n-button) {
  min-height: 24px;
  min-width: 24px;
  padding-inline: 4px;
}
.member-drag-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  box-sizing: border-box;
  width: 24px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: var(--la-color-text-primary);
  font: inherit;
  cursor: grab;
}
.member-drag-handle:active {
  cursor: grabbing;
}
.member-drag-handle:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}
.member-drag-handle:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 1px;
}
.member-drop-target {
  outline: 1px solid var(--la-color-link);
  outline-offset: 1px;
}
.member-drop-target::after {
  position: absolute;
  top: -1px;
  right: 0;
  left: 0;
  height: 2px;
  background: var(--la-color-link);
  content: '';
  pointer-events: none;
}
.member-drop-after::after {
  top: auto;
  bottom: -1px;
}
.member-order-move {
  transition: transform 180ms cubic-bezier(0.25, 1, 0.5, 1);
}
@media (prefers-reduced-motion: reduce) {
  .member-order-move {
    transition: none !important;
  }
}
/* Keep the alert's native warning surface; only align this confirmation's content. */
.settings-discard-content,
.settings-discard-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}
.settings-discard-content {
  gap: 12px;
}
.settings-discard-message {
  flex: 1 1 140px;
  min-width: 0;
}
.settings-discard-actions {
  gap: 8px;
  max-width: 100%;
}
.settings-discard-warning :deep(.n-alert__icon) {
  top: 50%;
  margin-top: 0;
  margin-bottom: 0;
  transform: translateY(-50%);
}
.settings-feedback {
  display: grid;
  gap: 12px;
  outline-offset: 3px;
}
</style>

<style scoped>
.settings-field-error {
  margin: 4px 0 0;
  font-size: 12px;
  color: v-bind('themeVars.errorColor');
  line-height: 1.5;
}
.member-input-field {
  min-width: 0;
}
.settings-footer {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}
.settings-footer > :last-child {
  margin-inline-start: auto;
}
.settings-validation-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 12px;
}
</style>

<style scoped>
.analysis-settings-embedded {
  height: 100%;
  min-height: 0;
}
.analysis-settings-embedded-content {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.analysis-settings-embedded .settings-scroll {
  flex: 1 1 0;
  min-height: 0;
}
.analysis-settings-embedded .analysis-settings-footer {
  flex: none;
  padding: 12px;
  border-top: 1px solid rgb(var(--la-card-border-rgb) / 0.14);
}
</style>

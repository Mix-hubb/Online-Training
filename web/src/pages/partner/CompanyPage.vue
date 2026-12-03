<script setup lang="ts">
// Partner area: the partner's own company details, edited in place. Only the partner changes them; admins read them on the Partners page.
import { onMounted, ref } from 'vue';
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue';
import DetailsForm from '@/components/common/DetailsForm.vue';
import DetailsList from '@/components/common/DetailsList.vue';
import * as api from '@/api/details';
import { errorMessage } from '@/api/client';
import { COMPANY, progress, type Details } from '@/utils/details';

const company = ref<Details | null>(null);
const loaded = ref(false);
const editing = ref(false);
const saved = ref(false);
const err = ref('');
onMounted(async () => {
  try {
    company.value = await api.myCompany();
  } catch (e) {
    err.value = errorMessage(e);
  }
  loaded.value = true;
});
const save = async (d: Details) => {
  company.value = await api.saveMyCompany(d);
};
</script>

<template>
  <div class="admin-page d-flex flex-column ga-6">
    <AdminPageHeader title="Company details" subtitle="Used for contracts, tax documents and payouts. Only you and our admins see them.">
      <v-btn v-if="loaded && !err && !editing" color="primary" @click="(editing = true), (saved = false)">{{ company ? 'Edit details' : 'Add details' }}</v-btn>
    </AdminPageHeader>
    <div v-if="err" class="callout danger" role="alert">{{ err }}</div>
    <v-skeleton-loader v-else-if="!loaded" type="article" color="surface" />
    <template v-else>
      <div v-if="saved" class="callout success" role="status">Company details saved.</div>
      <div v-if="!editing && company" class="text-body-2 text-muted">{{ progress(COMPANY, company).done }} of {{ progress(COMPANY, company).total }} fields filled in</div>
      <section class="panel pa-5">
        <DetailsForm v-if="editing" cards :sections="COMPANY" :initial="company" :save="save" @saved="(editing = false), (saved = true)" @cancel="editing = false" />
        <DetailsList v-else-if="company" :sections="COMPANY" :data="company" all />
        <p v-else class="ma-0 text-body-2 text-muted">You have not added your company details yet.</p>
      </section>
    </template>
  </div>
</template>

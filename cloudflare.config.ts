import { bindings, defineConfig, defineWorker, exports, triggers } from 'cf/config';
import { getDeployment } from './lib/deployment.ts';

const deployment = getDeployment();

export default defineConfig({
  accountId: deployment.accountId,
  worker: defineWorker({
    name: deployment.workerName,
    entrypoint: './worker/index.ts',
    compatibilityDate: '2026-11-12',
    compatibilityFlags: ['nodejs_compat'],
    workersDev: true,
    previewUrls: false,
    assets: {htmlHandling: 'none', notFoundHandling: 'none', runWorkerFirst: true},
    env: {
      ASSETS: bindings.assets(),
      FINANCE_FILES: bindings.r2({name: deployment.bucketName}),
      FINANCE_HOSTING: bindings.text('cloudflare'),
      WORKSPACE: bindings.durableObject({worker: deployment.workerName, exportName: 'FinanceWorkspace'}),
      ACCESS_ISSUER: bindings.text(deployment.accessIssuer),
      ACCESS_AUDIENCE: bindings.text(deployment.accessAudience),
      OWNER_EMAIL: bindings.text(deployment.ownerEmail),
    },
    exports: {FinanceWorkspace: exports.durableObject({storage: 'sqlite'})},
    triggers: [triggers.scheduled({schedule: '30 * * * *'})],
    observability: {enabled: true, redactQueryString: true, traces: {enabled: true}},
  }),
});

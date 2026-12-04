import copy,json,sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]));from gate import verify
root=Path(sys.argv.pop());m=json.loads((root/'gate-manifest.json').read_text())
class Gate(unittest.TestCase):
 def test_blocked(self):
  r=verify(m,root);self.assertEqual(r['gate'],'NO-GO');self.assertFalse(r['errors']);self.assertIn('file-picker',r['blocked'])
 def test_missing(self):
  a=copy.deepcopy(m);a['checks'].pop();self.assertTrue(verify(a,root)['errors'])
 def test_duplicate(self):
  a=copy.deepcopy(m);a['checks'].append(a['checks'][0]);self.assertTrue(verify(a,root)['errors'])
 def test_unknown(self):
  a=copy.deepcopy(m);a['checks'][0]['id']='inventado';self.assertTrue(verify(a,root)['errors'])
 def test_build_hash(self):
  a=copy.deepcopy(m);a['buildSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_evidence_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='core')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_manual_self_attestation(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='android-pwa')['status']='pass';self.assertTrue(verify(a,root)['errors'])
 def test_invalid_status(self):
  a=copy.deepcopy(m);a['checks'][0]['status']='ok';self.assertTrue(verify(a,root)['errors'])
 def test_base_pinned(self):
  a=copy.deepcopy(m);a['baseSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_asset_missing(self):
  a=copy.deepcopy(m);del a['pwaAssets']['sw.js'];self.assertTrue(verify(a,root)['errors'])
 def test_asset_hash(self):
  a=copy.deepcopy(m);a['pwaAssets']['sw.js']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_report_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='pdf-csv-small')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_portfolio_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='portfolio-scenarios')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_regression_missing(self):
  a=copy.deepcopy(m);a['checks']=[x for x in a['checks'] if x['id']!='rc21-regression'];self.assertTrue(verify(a,root)['errors'])
 def test_sw_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='sw-contract')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_new_regression_missing(self):
  a=copy.deepcopy(m);a['checks']=[x for x in a['checks'] if x['id']!='rc22-regression'];self.assertTrue(verify(a,root)['errors'])
 def test_contrast_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='contrast')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_migration_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='migration-synthetic')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_synthetic_does_not_promote_real_migration(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='migration-real')['status']='pass';self.assertTrue(verify(a,root)['errors'])
 def test_storage_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc23-storage')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_focus_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='navigation-focus')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_domain_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_idb_contract_does_not_promote_native(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='indexeddb-native')['status']='pass';self.assertTrue(verify(a,root)['errors'])
 def test_report_extended_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='full-report-edge')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_report_offline_does_not_promote_pwa(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='https-offline-update')['status']='pass';self.assertTrue(verify(a,root)['errors'])
 def test_reflow_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='reflow-css')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_history_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc25-history')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_history_missing(self):
  a=copy.deepcopy(m);a['checks']=[x for x in a['checks'] if x['id']!='rc25-history'];self.assertTrue(verify(a,root)['errors'])
 def test_orphan_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc26-orphan')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_orphan_missing(self):
  a=copy.deepcopy(m);a['checks']=[x for x in a['checks'] if x['id']!='rc26-orphan'];self.assertTrue(verify(a,root)['errors'])
 def test_budget_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc27-budget')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_budget_visual_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc27-budget')['visualEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc28_ui_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc28-ui')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc29_domain_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc29-domain')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc29_ui_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc29-ui')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc30_domain_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc30-domain')['evidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc32_recovery_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc30-domain')['recoveryEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc32_recovery_ui_evidence(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc30-domain')['recoveryUiEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc33_layout_evidence(self):
  a=copy.deepcopy(m)
  c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['layoutEvidenceSha256']='0'*64
  self.assertTrue(verify(a,root)['errors'])
 def test_rc34_refinement_evidence(self):
  a=copy.deepcopy(m)
  c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['refinementEvidenceSha256']='0'*64
  self.assertTrue(verify(a,root)['errors'])
 def test_rc36_history_chain_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='rc24-idb-contract')['historyChainEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc36_history_module_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['historyModuleEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc36_visual_evidence(self):
  a=copy.deepcopy(m);c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['rc36VisualEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc37_models_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['rc37ModelsEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc37_visual_hash(self):
  a=copy.deepcopy(m);c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['rc37VisualEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc38_search_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['rc38SearchEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc38_visual_hash(self):
  a=copy.deepcopy(m);c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['rc38VisualEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc40_search_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['rc40SearchEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc40_pagers_hash(self):
  a=copy.deepcopy(m);c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['rc40PagersEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc39_performance_hash(self):
  a=copy.deepcopy(m);next(x for x in a['checks'] if x['id']=='domain-esm')['rc39PerformanceEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
 def test_rc39_pager_hash(self):
  a=copy.deepcopy(m);c=next(x for x in a['checks'] if x['id']=='ui-mock');c['status']='pass';c['rc39PagerEvidenceSha256']='0'*64;self.assertTrue(verify(a,root)['errors'])
unittest.main()

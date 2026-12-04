"""Cria manifesto local; gate.py verifica conteúdo em vez de confiar nos status."""
import sys,json,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]));from gate import REQUIRED,LOCAL,VERSION
root=Path(sys.argv[1]);sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
files={'rc30-domain':'rc30-domain-after.json','rc29-domain':'rc29-domain-after.json','rc29-ui':'rc29-ui-after.json','rc28-ui':'rc28-ui-after.json','rc27-budget':'rc27-budget-after.json','rc26-orphan':'rc26-orphan-after.json','rc25-history':'rc25-history-after.json','core':'core.json','scenarios':'scenarios.json','ui-mock':'RC41-interface.json','pdf-csv-small':'reports-edge.json','portfolio-scenarios':'portfolio-scenarios.json','rc21-regression':'regression-after.json','sw-contract':'sw-contract.json','rc22-regression':'rc22-after.json','contrast':'contrast-after.json','migration-synthetic':'migration.json','rc23-storage':'rc23-storage-after.json','navigation-focus':'focus-after.json','rc24-idb-contract':'rc24-idb-after.json','domain-esm':'domain.json','reflow-css':'reflow-after.json','full-report-edge':'report-extended.json'}
# Uma execução incompleta não recebe aprovação por ausência de evidência.
extra={
 'domain-esm':{'historyModuleEvidenceSha256':'history-esm.json','rc37ModelsEvidenceSha256':'rc37-models.json','rc38SearchEvidenceSha256':'rc38-search.json','rc39PerformanceEvidenceSha256':'rc39-performance.json','rc40SearchEvidenceSha256':'rc40-search.json','rc41ObjectivesEvidenceSha256':'rc41-objectives.json','objectivesPlanningEvidenceSha256':'objectives-planning.json','financialHealthEvidenceSha256':'financial-health.json'},
 'rc30-domain':{'recoveryEvidenceSha256':'rc32-recovery-after.json','recoveryUiEvidenceSha256':'rc32-recovery-ui.json'},
 'rc27-budget':{'visualEvidenceSha256':'rc27-visual-after.json'},
 'ui-mock':{'layoutEvidenceSha256':'rc33-visual.json','refinementEvidenceSha256':'rc34-visual.json','rc35VisualEvidenceSha256':'rc35-visual.json','rc36VisualEvidenceSha256':'rc36-visual.json','rc37VisualEvidenceSha256':'rc37-visual.json','rc38VisualEvidenceSha256':'rc38-visual.json','rc39PagerEvidenceSha256':'rc39-pager.json','rc40PagersEvidenceSha256':'rc40-pagers.json','rc41ObjectivesUiEvidenceSha256':'rc41-objectives-ui.json'},
 'rc24-idb-contract':{'historyKeysEvidenceSha256':'rc35-history-keys.json','historyChainEvidenceSha256':'rc36-history-chain.json'},
}
checks=[]
executed={item['name']:item['exitCode'] for item in json.loads((root/'executor.json').read_text())}
required_runs={'domain-esm':['domain','history-esm','rc41-objectives','objectives-planning','financial-health'], 'ui-mock':['browser','rc33-visual','rc34-visual','rc41-objectives-ui'], 'reflow-css':['reflow'], 'navigation-focus':['focus'], 'contrast':['contrast'], 'pdf-csv-small':['report'], 'full-report-edge':['extended']}
for ident in sorted(REQUIRED):
 evidence={**({'evidenceSha256':files[ident]} if ident in files else {}),**extra.get(ident,{})}
 missing=[name for name in evidence.values() if not (root/name).is_file()]
 ran=all(executed.get(name)==0 for name in required_runs.get(ident,[]))
 check={'id':ident,'status':'pass' if ident in LOCAL and not missing and ran else 'blocked'}
 check.update({field:sha(root/name) for field,name in evidence.items() if (root/name).is_file()})
 if missing:check['missingEvidence']=missing
 checks.append(check)
m={'version':VERSION,'baseSha256':sha(root/'baseline-rc29.html'),'buildSha256':sha(root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html'),'pwaIndexSha256':sha(root/'pwa/index.html'),'pwaAssets':{p.name:sha(p) for p in sorted((root/'pwa').iterdir())},'checks':checks}
(root/'gate-manifest.json').write_text(json.dumps(m,indent=2))

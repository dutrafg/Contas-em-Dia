"""Gate local conservador: valida identidade e resultados; não autentica testes externos."""
import hashlib,json,sys
from pathlib import Path
REQUIRED={'base','core','scenarios','ui-mock','pdf-csv-small','indexeddb-native','migration-real','file-picker','windows-pwa','android-pwa','https-offline-update','remote-ci','full-a11y-security','full-report-edge','full-finance-portfolio','full-visual','source-reconciliation','portfolio-scenarios','rc21-regression','sw-contract','rc22-regression','contrast','migration-synthetic','rc23-storage','navigation-focus','rc24-idb-contract','domain-esm','reflow-css','rc25-history','rc26-orphan','rc27-budget','rc28-ui','rc29-domain','rc29-ui','rc30-domain'}
LOCAL={'base','core','scenarios','ui-mock','pdf-csv-small','portfolio-scenarios','rc21-regression','sw-contract','rc22-regression','contrast','migration-synthetic','rc23-storage','navigation-focus','rc24-idb-contract','domain-esm','reflow-css','full-report-edge','rc25-history','rc26-orphan','rc27-budget','rc28-ui','rc29-domain','rc29-ui','rc30-domain'}
VERSION='1.7.0-rc.41'
BASE_SHA='fc5f4d9fa8a1c78e68226843d4216cad75d44ebeadcb1744d650566ffb1da25f'
PWA_FILES={'index.html','manifest.webmanifest','sw.js','icon-192.png','icon-512.png'}
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def verify(m,root):
 errors=[]; blocked=[]; checks=m.get('checks',[]); ids=[c.get('id') for c in checks]
 # Uma evidência declarada é autenticada mesmo se outra etapa do requisito bloqueou.
 evidence_files={'evidenceSha256':{'reflow-css':'reflow-after.json','full-report-edge':'report-extended.json','pdf-csv-small':'reports-edge.json','contrast':'contrast-after.json','navigation-focus':'focus-after.json','ui-mock':'RC41-interface.json','rc27-budget':'rc27-budget-after.json','rc28-ui':'rc28-ui-after.json','rc29-ui':'rc29-ui-after.json','rc30-domain':'rc30-domain-after.json'},'recoveryEvidenceSha256':{'rc30-domain':'rc32-recovery-after.json'},'recoveryUiEvidenceSha256':{'rc30-domain':'rc32-recovery-ui.json'},'visualEvidenceSha256':{'rc27-budget':'rc27-visual-after.json'}}
 for c in checks:
  for field,by_id in evidence_files.items():
   name=by_id.get(c.get('id'))
   if name and c.get(field) and (not (root/name).is_file() or c[field]!=sha(root/name)):errors.append('hash da evidência divergente: '+str(c.get('id'))+' '+field)
 if len(ids)!=len(set(ids)):errors.append('IDs duplicados')
 if set(ids)!=REQUIRED:errors.append('checks faltantes/desconhecidos: '+str(sorted(set(ids)^REQUIRED)))
 if m.get('version')!=VERSION:errors.append('versão divergente')
 if m.get('baseSha256')!=BASE_SHA:errors.append('base não corresponde ao checkpoint RC29')
 assets=m.get('pwaAssets',{})
 if not isinstance(assets,dict) or set(assets)!=PWA_FILES:errors.append('manifesto de arquivos PWA incompleto')
 else:
  for name,expected in assets.items():
   try:
    if sha(root/'pwa'/name)!=expected:errors.append('arquivo PWA divergente: '+name)
   except OSError:errors.append('arquivo PWA ausente: '+name)
 for key,name in [('buildSha256','Contas-em-Dia-v1.7.0-RC41-Homologacao.html'),('pwaIndexSha256','pwa/index.html'),('baseSha256','baseline-rc29.html')]:
  try:
   if sha(root/name)!=m.get(key):errors.append('hash divergente: '+name)
  except OSError:errors.append('arquivo ausente: '+name)
 try:
  # O primeiro script é o runtime gerado pelo build; os demais são dependências incorporadas.
  runtime=(root/'Contas-em-Dia-v1.7.0-RC41-Homologacao.html').read_bytes().split(b'<script>',1)[1].split(b'</script>',1)[0]
  runtime_hash=hashlib.sha256(runtime).hexdigest()
 except (OSError,IndexError):
  errors.append('runtime ausente no build');runtime_hash=None
 for c in checks:
  ident,status=c.get('id'),c.get('status')
  if status not in {'pass','fail','pending','blocked'}:errors.append('status inválido: '+str(ident));continue
  if ident not in LOCAL:
   blocked.append(ident)
   if status=='pass':errors.append('aprovação externa não verificável localmente: '+str(ident))
   continue
  if status!='pass':blocked.append(ident);continue
  if ident=='base':continue
  files={'rc30-domain':'rc30-domain-after.json','rc29-domain':'rc29-domain-after.json','rc29-ui':'rc29-ui-after.json','rc28-ui':'rc28-ui-after.json','rc27-budget':'rc27-budget-after.json','rc26-orphan':'rc26-orphan-after.json','rc25-history':'rc25-history-after.json','core':'core.json','scenarios':'scenarios.json','ui-mock':'RC41-interface.json','pdf-csv-small':'reports-edge.json','portfolio-scenarios':'portfolio-scenarios.json','rc21-regression':'regression-after.json','sw-contract':'sw-contract.json','rc22-regression':'rc22-after.json','contrast':'contrast-after.json','migration-synthetic':'migration.json','rc23-storage':'rc23-storage-after.json','navigation-focus':'focus-after.json','rc24-idb-contract':'rc24-idb-after.json','domain-esm':'domain.json','reflow-css':'reflow-after.json','full-report-edge':'report-extended.json'}
  try:
   p=root/files[ident]; j=json.loads(p.read_text())
   if c.get('evidenceSha256')!=sha(p):raise ValueError('hash da evidência')
   if ident in {'core','scenarios','portfolio-scenarios','rc21-regression','rc22-regression','migration-synthetic','rc23-storage','rc24-idb-contract','rc25-history','rc26-orphan','rc27-budget'} and j.get('runtimeSha256')!=runtime_hash:raise ValueError('runtime da evidência divergente')
   if ident in {'core','ui-mock','pdf-csv-small','migration-synthetic','rc22-regression','rc23-storage'}:
    names=[x['name'] for x in j['checks']]
    if len(set(names))!=len(names):raise ValueError('nomes de testes duplicados')
   if ident in {'rc24-idb-contract','domain-esm','reflow-css','full-report-edge','rc25-history','rc26-orphan','rc27-budget'}:
    names=[x['name'] for x in j['checks']]
    counts={'rc24-idb-contract':10,'domain-esm':5,'reflow-css':49,'full-report-edge':15,'rc25-history':11,'rc26-orphan':5,'rc27-budget':4}
    if len(names)!=counts[ident] or len(set(names))!=len(names) or any(x['status']!='ok' for x in j['checks']):raise ValueError('suíte RC37 incompleta, duplicada ou falha')
   if ident=='rc30-domain':
    if j['runtimeSha256']!=runtime_hash or len(j['checks'])!=6 or len({x['name'] for x in j['checks']})!=6 or any(x['status']!='ok' for x in j['checks']):raise ValueError('regressões RC37 incompletas ou divergentes')
    recovery=root/'rc32-recovery-after.json'; r=json.loads(recovery.read_text())
    if c.get('recoveryEvidenceSha256')!=sha(recovery) or r['runtimeSha256']!=runtime_hash or len(r['checks'])!=5 or len({x['name'] for x in r['checks']})!=5 or any(x['status']!='ok' for x in r['checks']):raise ValueError('regressões de recuperação RC37 incompletas ou divergentes')
    ui=root/'rc32-recovery-ui.json'; u=json.loads(ui.read_text())
    if c.get('recoveryUiEvidenceSha256')!=sha(ui) or u['buildSha256']!=m.get('buildSha256') or u['pageErrors'] or len(u['checks'])!=3 or len({x['name'] for x in u['checks']})!=3 or any(x['status']!='ok' for x in u['checks']):raise ValueError('interface de recuperação RC37 incompleta ou divergente')
   if ident in {'rc29-domain','rc29-ui'}:
    expected=3 if ident=='rc29-domain' else 2
    if len(j['checks'])!=expected or len({x['name'] for x in j['checks']})!=expected or any(x['status']!='ok' for x in j['checks']):raise ValueError('regressões RC37 incompletas ou falhas')
    if ident=='rc29-domain' and j['runtimeSha256']!=runtime_hash:raise ValueError('runtime RC37 divergente')
    if ident=='rc29-ui' and (j['buildSha256']!=m.get('buildSha256') or j['pageErrors']):raise ValueError('interface RC37 divergente')
   if ident=='rc28-ui':
    if j['buildSha256']!=m.get('buildSha256') or j['pageErrors'] or len(j['checks'])!=3 or len({x['name'] for x in j['checks']})!=3 or any(x['status']!='ok' for x in j['checks']):raise ValueError('regressões RC37 incompletas ou divergentes')
   if ident=='rc27-budget':
    visual=root/'rc27-visual-after.json'; v=json.loads(visual.read_text())
    if c.get('visualEvidenceSha256')!=sha(visual) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=6 or len({x['name'] for x in v['checks']})!=6 or any(x['status']!='ok' for x in v['checks']):raise ValueError('evidência visual do orçamento incompleta ou divergente')
   if ident=='rc24-idb-contract':
    evidence=root/'rc35-history-keys.json'; h=json.loads(evidence.read_text())
    if c.get('historyKeysEvidenceSha256')!=sha(evidence) or h['runtimeSha256']!=runtime_hash or len(h['checks'])!=4 or len({x['name'] for x in h['checks']})!=4 or any(x['status']!='ok' for x in h['checks']):raise ValueError('proteção de chaves de histórico incompleta ou divergente')
    chain=root/'rc36-history-chain.json'; h=json.loads(chain.read_text())
    if c.get('historyChainEvidenceSha256')!=sha(chain) or h['runtimeSha256']!=runtime_hash or len(h['checks'])!=4 or len({x['name'] for x in h['checks']})!=4 or any(x['status']!='ok' for x in h['checks']):raise ValueError('cadeia de histórico incompleta ou divergente')
   if ident=='domain-esm':
    module=(root/'domain-finance.mjs').read_bytes()
    if hashlib.sha256(module).hexdigest()!=j['moduleSha256']:raise ValueError('módulo ES divergente')
    inline=b'\n'.join(line.removeprefix(b'export ') for line in module.split(b'\n'))
    hist=(root/'domain-history.mjs').read_bytes(); ev=root/'history-esm.json'; h=json.loads(ev.read_text())
    if c.get('historyModuleEvidenceSha256')!=sha(ev) or h['moduleSha256']!=hashlib.sha256(hist).hexdigest() or len(h['checks'])!=5 or len({x['name'] for x in h['checks']})!=5 or any(x['status']!='ok' for x in h['checks']):raise ValueError('módulo de histórico divergente')
    ev=root/'rc37-models.json'; a=json.loads(ev.read_text())
    if c.get('rc37ModelsEvidenceSha256')!=sha(ev) or a['moduleSha256']!=hashlib.sha256(module).hexdigest() or len(a['checks'])!=6 or len({x['name'] for x in a['checks']})!=6 or any(x['status']!='ok' for x in a['checks']):raise ValueError('modelos RC37 divergentes')
    ev=root/'rc38-search.json'; a=json.loads(ev.read_text())
    if c.get('rc38SearchEvidenceSha256')!=sha(ev) or a['moduleSha256']!=hashlib.sha256(module).hexdigest() or len(a['checks'])!=6 or len({x['name'] for x in a['checks']})!=6 or any(x['status']!='ok' for x in a['checks']):raise ValueError('pesquisa RC39 divergente')
    ev=root/'rc39-performance.json'; a=json.loads(ev.read_text())
    if c.get('rc39PerformanceEvidenceSha256')!=sha(ev) or a['moduleSha256']!=hashlib.sha256(module).hexdigest() or len(a['checks'])!=4 or len({x['name'] for x in a['checks']})!=4 or any(x['status']!='ok' for x in a['checks']):raise ValueError('equivalência da pesquisa RC39 incompleta ou divergente')
    ev=root/'rc40-search.json'; a=json.loads(ev.read_text())
    if c.get('rc40SearchEvidenceSha256')!=sha(ev) or a['moduleSha256']!=hashlib.sha256(module).hexdigest() or a['referenceSha256']!='1ff194f983bf3ab364ebd7071ecd52a31893bb94ff00c55420a457c867d253b1' or len(a['checks'])!=4 or len({x['name'] for x in a['checks']})!=4 or any(x['status']!='ok' for x in a['checks']):raise ValueError('pesquisa RC40 incompleta ou divergente')
    objectives=(root/'domain-objectives.mjs').read_bytes()
    health=(root/'domain-health.mjs').read_bytes()
    combined=b'\n'.join(line.removeprefix(b'export ') for line in (module+b'\n'+hist+b'\n'+objectives+b'\n'+health).split(b'\n'))
    if not runtime.startswith(b'(() => {\n'+combined+b'\n'):raise ValueError('módulos ES não correspondem ao runtime testado')
   if ident=='reflow-css':
    expected={f'{w}x{h} {t}' for w,h in [(1366,768),(1093,614),(911,512),(683,384),(320,568),(390,844),(844,390)] for t in ('resumo','lancamentos','agenda','limites','relatorios','investimentos','ajustes')}
    if j['buildSha256']!=m.get('buildSha256') or j['pageErrors'] or set(names)!=expected:raise ValueError('reflow CSS incompleto ou divergente')
   if ident=='full-report-edge':
    # Offline do exportador local, não aprovação do PWA instalado.
    expected={'RC41-extreme-100k.csv','RC41-extreme-full.csv','RC41-extreme-full.pdf','RC41-extreme-summary.pdf'}
    if j['buildSha256']!=m.get('buildSha256') or j['offline'] is not True or j['externalRequests'] or set(j['artifacts'])!=expected:raise ValueError('relatórios extremos incompletos ou divergentes')
    for name,expected_hash in j['artifacts'].items():
     if sha(root/name)!=expected_hash:raise ValueError('relatório extremo divergente: '+name)
   if ident=='navigation-focus' and (j['buildSha256']!=m.get('buildSha256') or len(j['checks'])!=3 or len({x['name'] for x in j['checks']})!=3 or any(x['status']!='ok' for x in j['checks'])):raise ValueError('navegação por teclado incompleta ou falha')
   if ident=='rc23-storage' and (len(j['checks'])!=7 or any(x['status']!='ok' for x in j['checks'])):raise ValueError('regressões de armazenamento RC37 incompletas ou falhas')
   if ident=='rc22-regression' and (len(j['checks'])!=7 or any(x['status']!='ok' for x in j['checks'])):raise ValueError('regressões RC22 incompletas ou falhas')
   if ident=='contrast':
    expected={(p,s,e) for p in ('esmeralda','midnight','ocean','minimal','slate') for s in ('light','dark') for e in ('.brand small','nav .active','nav button:not(.active)','.eyebrow','.primary','.hint','.green','.red','.blue','input')}
    actual={(x['palette'],x['scheme'],x['selector']) for x in j['checks']}
    if j['buildSha256']!=m.get('buildSha256') or len(j['checks'])!=100 or actual!=expected or any(x['status']!='ok' or not 4.5<=x['ratio']<=21 for x in j['checks']):raise ValueError('contraste incompleto ou falho')
   if ident=='migration-synthetic':
    if len(j['checks'])!=18 or any(x['status']!='ok' for x in j['checks']) or set(j['sources'])!={f'RC{i}' for i in range(15,30)} or j['sources']['RC29']!=BASE_SHA:raise ValueError('migração sintética incompleta ou falha')
   if ident=='core':
    if len({(x['module'],x['id']) for x in j['suite']})!=len(j['suite']):raise ValueError('verificações internas duplicadas')
    if j.get('version')!=VERSION or len(j['checks'])!=24 or any(x['status']!='ok' for x in j['checks']) or sum(x['status']=='ok' for x in j['suite'])!=342 or any(x['status'] not in {'ok','info'} for x in j['suite']) or j.get('suiteError'):raise ValueError('núcleo incompleto ou falho')
   if ident=='scenarios' and (j['cases']!=10000 or j['passed']!=10000 or j['failures'] or {x['size'] for x in j['load']}!={1000,10000,100000} or any(x['status']!='ok' for x in j['load'])):raise ValueError('cenários incompletos ou falhos')
   if ident=='ui-mock' and (j['buildSha256']!=m.get('buildSha256') or len(j['checks'])!=62 or any(x['status']!='ok' for x in j['checks']) or j['pageErrors']):raise ValueError('interface incompleta ou falha')
   if ident=='ui-mock':
    new=root/'rc35-visual.json'; v=json.loads(new.read_text())
    if c.get('rc35VisualEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=4 or len({x['name'] for x in v['checks']})!=4 or any(x['status']!='ok' for x in v['checks']):raise ValueError('refinamentos RC37 incompletos ou divergentes')
    new=root/'rc36-visual.json'; v=json.loads(new.read_text())
    if c.get('rc36VisualEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=6 or len({x['name'] for x in v['checks']})!=6 or any(x['status']!='ok' for x in v['checks']):raise ValueError('refinamentos RC37 incompletos ou divergentes')
    new=root/'rc37-visual.json'; v=json.loads(new.read_text())
    if c.get('rc37VisualEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=6 or len({x['name'] for x in v['checks']})!=6 or any(x['status']!='ok' for x in v['checks']):raise ValueError('refinamentos de Resumo e Agenda RC37 divergentes')
    new=root/'rc38-visual.json'; v=json.loads(new.read_text())
    if c.get('rc38VisualEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=9 or len({x['name'] for x in v['checks']})!=9 or any(x['status']!='ok' for x in v['checks']):raise ValueError('interface RC39 divergente')
    new=root/'rc39-pager.json'; v=json.loads(new.read_text())
    if c.get('rc39PagerEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=6 or len({x['name'] for x in v['checks']})!=6 or any(x['status']!='ok' for x in v['checks']):raise ValueError('paginação e filtros RC39 divergentes')
    new=root/'rc40-pagers.json'; v=json.loads(new.read_text())
    if c.get('rc40PagersEvidenceSha256')!=sha(new) or v['buildSha256']!=m.get('buildSha256') or v['pageErrors'] or len(v['checks'])!=6 or len({x['name'] for x in v['checks']})!=6 or any(x['status']!='ok' for x in v['checks']):raise ValueError('paginação compartilhada RC40 incompleta ou divergente')
    for filename, field, count in (
        ('rc33-visual.json', 'layoutEvidenceSha256', 7),
        ('rc34-visual.json', 'refinementEvidenceSha256', 5),
    ):
     visual=root/filename
     checked=json.loads(visual.read_text())
     visual_checks=checked['checks']
     names={(item['width'],item['name']) for item in visual_checks}
     if (c.get(field)!=sha(visual) or checked['buildSha256']!=m.get('buildSha256')
         or checked.get('scope')!='HTML em origem de arquivo' or checked['pageErrors'] or len(visual_checks)!=3*count or len(names)!=3*count
         or {width for width,_ in names}!={320,390,1366}
         or any(sum(w==width for w,_ in names)!=count for width in (320,390,1366))
         or any(item['status']!='ok' for item in visual_checks)):
      raise ValueError('regressões de layout incompletas ou divergentes: '+filename)
   if ident in {'domain-esm','ui-mock'}:
    domain=ident=='domain-esm'; filename='rc41-objectives.json' if domain else 'rc41-objectives-ui.json'; field='rc41ObjectivesEvidenceSha256' if domain else 'rc41ObjectivesUiEvidenceSha256'
    ev=root/filename; obj=json.loads(ev.read_text()); n=11 if domain else 9
    if c.get(field)!=sha(ev) or obj.get('runtimeSha256' if domain else 'buildSha256')!=(runtime_hash if domain else m.get('buildSha256')) or obj.get('pageErrors') or len(obj['checks'])!=n or len({x['name'] for x in obj['checks']})!=n or any(x['status']!='ok' for x in obj['checks']):raise ValueError('objetivos RC41: evidência incompleta ou divergente')
   if ident=='domain-esm':
    plan=root/'objectives-planning.json'; planning=json.loads(plan.read_text())
    if c.get('objectivesPlanningEvidenceSha256')!=sha(plan) or planning.get('status')!='ok' or planning.get('checks')!=20:raise ValueError('planejamento de objetivos incompleto')
    health_evidence=root/'financial-health.json'; health_result=json.loads(health_evidence.read_text())
    if c.get('financialHealthEvidenceSha256')!=sha(health_evidence) or health_result.get('status')!='ok' or health_result.get('checks')!=23:raise ValueError('indicadores financeiros incompletos')
   if ident=='portfolio-scenarios' and (j['cases']!=10000 or j['passed']!=10000 or j['failures']):raise ValueError('cenários patrimoniais incompletos ou falhos')
   if ident in {'rc21-regression','sw-contract'}:
    expected_count=3 if ident=='rc21-regression' else 8
    if len(j['checks'])!=expected_count or len({x['name'] for x in j['checks']})!=expected_count or any(x['status']!='ok' for x in j['checks']):raise ValueError('verificações incompletas, duplicadas ou falhas')
    if ident=='sw-contract' and j['swSha256']!=assets.get('sw.js'):raise ValueError('SW da evidência divergente')
   if ident=='pdf-csv-small':
    if j['buildSha256']!=m.get('buildSha256') or len(j['checks'])!=5 or any(x['status']!='ok' for x in j['checks']):raise ValueError('relatórios incompletos ou falhos')
    expected_names={f'RC41-{kind}.{ext}' for kind in ('long','empty','filtered','relatorio-sintetico') for ext in ('pdf','csv')}
    if set(j['artifacts'])!=expected_names:raise ValueError('artefatos PDF/CSV incompletos')
    for name,expected in j['artifacts'].items():
     if sha(root/name)!=expected:raise ValueError('artefato de relatório divergente: '+name)
  except (OSError,ValueError,KeyError,TypeError) as e:errors.append(f'{ident}: {e}')
 return {'gate':'NO-GO' if errors or blocked else 'GO','errors':errors,'blocked':sorted(set(blocked)),'scope':'Verificador local; aprovação física e remota exige validação independente.'}
if __name__=='__main__':
 root=Path(sys.argv[1]);result=verify(json.loads((root/'gate-manifest.json').read_text()),root);print(json.dumps(result,ensure_ascii=False,indent=2));sys.exit(0 if result['gate']=='GO' else 1)

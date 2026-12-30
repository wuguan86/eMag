import { useEffect, useRef, useState } from 'react';
import { Check, Expand, X, ArrowRight } from 'lucide-react';

const scenes = [
  {
    label: '批量选品', file: 'batch-listing.png', id: 'insight',
    title: '把候选商品放在一起比',
    description: '在 eMAG 搜索页或类目页打开选品大表，集中查看同一批商品的售价、评分和卖家信息。',
    highlights: ['对比商品报价和竞争情况', '导出 CSV，继续筛选候选商品'],
  },
  {
    label: '1688 找货', file: 'follow-selling-1688.png', id: 'sourcing',
    title: '用商品主图找同款货源',
    description: '在商品页核对品牌和跟卖报价，点击侧栏里的图搜按钮，直接用当前主图去 1688 找货。',
    highlights: ['区分全新跟卖与 Resigilate 翻新报价', '无需手动保存和上传商品图'],
  },
  {
    label: '利润试算', file: 'profit-calculator.png', id: 'profit',
    title: '卖出一件，能赚多少？',
    description: '把采购价、头程、配送费和平台佣金都算进去。调整售价，就能看到预估净利润和净利率的变化。',
    highlights: ['切换三站 VAT 参考税率', '查看盈亏平衡售价和投资回报率'],
  },
  {
    label: 'GPSR 标签', file: 'gpsr-label.png', id: 'gpsr',
    title: '复用企业资料，批量出标签',
    description: '从 1688 导入商品资料，套用制造商和欧盟负责人模板。打印前逐项核对产品信息和追溯标识。',
    highlights: ['预览标签，导出 PDF 或 PNG', '支持多 SKU 批量导出 70 × 80 mm 热敏 PDF'],
  },
];

type Scene = typeof scenes[number];

function Screenshot({ scene, hero = false }: { scene: Scene; hero?: boolean }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const previewImage = useRef<HTMLImageElement>(null);
  const file = hero && scene.id === 'sourcing' ? 'hero-product.webp' : scene.file;
  const source = '/assets/previews/' + file;
  const alt = scene.label + '界面截图';

  useEffect(() => {
    // 预渲染的图片可能在 React 接管前已加载，接管时补查实际状态。
    const image = previewImage.current;
    if (image?.complete) setStatus(image.naturalWidth > 0 ? 'ready' : 'error');
  }, [attempt]);

  return <div className="screenshot" data-scene={scene.id}>
    {status === 'error'
      ? <button className="retry" onClick={() => { setAttempt(attempt + 1); setStatus('loading'); }}>图片加载失败，点击重试</button>
      : <button className="zoom" disabled={status !== 'ready'} aria-label={'放大查看' + alt}
          onClick={() => dialog.current?.showModal()}>
          <img key={attempt} ref={previewImage} src={source} alt={alt} loading={hero ? 'eager' : 'lazy'}
            onLoad={() => setStatus('ready')} onError={() => setStatus('error')}/>
          <span><Expand size={18}/></span>
        </button>}
    <dialog ref={dialog} className="preview-lightbox" aria-label={alt}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <button className="lightbox-close" aria-label="关闭预览" onClick={() => dialog.current?.close()}><X/></button>
      {status === 'ready' && <img src={source} alt={alt}/>}
    </dialog>
  </div>;
}

export function Demo() {
  const [active, setActive] = useState(scenes[1]);
  return <div className="demo">
    <Screenshot key={active.id} scene={active} hero/>
    <div className="switcher" role="group" aria-label="切换演示场景">
      {scenes.map(scene => <button key={scene.id} aria-pressed={scene === active}
        onClick={() => setActive(scene)}>{scene.label}</button>)}
    </div>
  </div>;
}

export function Features() {
  return <section className="section-wrap features" id="features" aria-label="产品功能">
    {scenes.map((scene, index) => <article key={scene.id} id={scene.id}>
      <div>
        <p className="eyebrow">0{index + 1} / {scene.label}</p>
        <h2>{scene.title}</h2>
        <p>{scene.description}</p>
        <ul>{scene.highlights.map(item => <li key={item}><Check size={18}/>{item}</li>)}</ul>
        {scene.id === 'profit' && <a className="link" href="#calculator">在线试算利润 <ArrowRight size={17}/></a>}
      </div>
      <Screenshot scene={scene}/>
    </article>)}
  </section>;
}

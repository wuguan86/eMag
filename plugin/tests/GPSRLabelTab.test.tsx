import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GPSRLabelTab } from '../src/components/GPSRLabelTab';
import { flushStorage } from '../src/storage/localStore';
import * as productImport from '../src/utils/productImport';

beforeEach(() => { localStorage.clear(); vi.unstubAllGlobals(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('GPSR 标签表单', () => {
  it('材质选项显示中文和三种当地语言', async () => {
    render(<GPSRLabelTab product={null}/>);
    const materialSelect = screen.getByRole('combobox', { name: '产品材质' }) as HTMLSelectElement;

    expect(Array.from(materialSelect.options, ({ value, text }) => [value, text])).toEqual(expect.arrayContaining([
      ['', '请选择材质'],
      ['plastic', '塑料 · Plastic / Пластмаса / Műanyag'],
      ['silicone', '硅胶 · Silicon / Силикон / Szilikon'],
      ['metal', '金属 · Metal / Метал / Fém'],
      ['stainlessSteel', '不锈钢 · Oțel inoxidabil / Неръждаема стомана / Rozsdamentes acél'],
      ['textile', '织物 · Textil / Текстил / Textil'],
      ['wood', '木质 · Lemn / Дърво / Fa'],
      ['custom', '其他材质（手动填写）'],
    ]));
    fireEvent.change(materialSelect, { target: { value: 'custom' } });
    fireEvent.change(screen.getByLabelText('材质 · 罗马尼亚语 · RO'), { target: { value: 'Plută' } });
    expect((screen.getByLabelText('材质 · 罗马尼亚语 · RO') as HTMLInputElement).value).toBe('Plută');
    await screen.findByRole('alert');
  });

  it('仅显示产品编号输入框，不显示批次输入框', () => {
    render(<GPSRLabelTab product={null}/>);

    expect(screen.getByLabelText('产品编号')).toBeTruthy();
    expect(screen.getByLabelText(/产品尺寸/)).toBeTruthy();
    expect(screen.queryByLabelText('型号 · Model No.')).toBeNull();
    expect(screen.queryByLabelText('生产批次 · Batch No.')).toBeNull();
  });

  it('导入当前商品后自动按导入的基础编号生成 SKU 编号', async () => {
    vi.spyOn(productImport, 'readCurrentProduct').mockResolvedValue({
      source: { text: '测试商品', language: 'zh-CN' },
      fields: { material: 'plastic', model: 'AM7206', productSize: '' },
      skus: ['紫色 / S', '紫色 / M', '紫色 / L'],
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage: async () => ({ ok: false, error: '提炼服务暂不可用。' }) } });
    render(<GPSRLabelTab product={null}/>);
    fireEvent.click(screen.getByRole('button', { name: '多 SKU 批量导出' }));
    fireEvent.click(screen.getByRole('button', { name: '从当前商品导入' }));

    await waitFor(() => expect((screen.getByLabelText('产品编号') as HTMLInputElement).value).toBe('AM7206'));
    await waitFor(() => expect((screen.getByLabelText('产品编号 1') as HTMLInputElement).value).toBe('AM7206-1'));
    expect((screen.getByLabelText('产品编号 2') as HTMLInputElement).value).toBe('AM7206-2');
    expect((screen.getByLabelText('产品编号 3') as HTMLInputElement).value).toBe('AM7206-3');
  });

  it('清空重填时清除产品尺寸', () => {
    render(<GPSRLabelTab product={null}/>);
    const productSize = screen.getByLabelText(/产品尺寸/) as HTMLInputElement;
    fireEvent.change(productSize, { target: { value: '42 cm' } });
    fireEvent.click(screen.getByRole('button', { name: '清空重填' }));
    expect(productSize.value).toBe('');
  });

  it('分区导航在隔离容器内定位目标且不修改页面地址', () => {
    render(<GPSRLabelTab product={null}/>);
    const settings = screen.getByRole('heading', { name: '标签尺寸与安全信息' }).closest('section')!;
    const scrollToSection = vi.fn();
    settings.scrollIntoView = scrollToSection;
    fireEvent.click(within(screen.getByRole('navigation', { name: 'GPSR 标签分区' })).getByRole('button', { name: '标签设置' }));
    expect(scrollToSection).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
  });

  it('默认收起企业详细字段，摘要提示资料状态并可展开编辑', async () => {
    render(<GPSRLabelTab product={null}/>);
    const rep = screen.getByRole('heading', { name: '欧盟责任人 · EU REP' }).closest('section')!;

    expect(within(rep).getByText('资料未填写完整')).toBeTruthy();
    expect(within(rep).queryByRole('textbox', { name: 'Company Name' })).toBeNull();
    fireEvent.click(within(rep).getByRole('button', { name: '填写资料' }));
    expect(within(rep).getByLabelText('Company Name')).toBeTruthy();
    expect(within(rep).queryByLabelText(/^Phone/)).toBeNull();
    expect(within(rep).getByRole('button', { name: '收起编辑' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('收起已填写企业资料后显示关键信息摘要', async () => {
    render(<GPSRLabelTab product={null}/>);
    const rep = screen.getByRole('heading', { name: '欧盟责任人 · EU REP' }).closest('section')!;
    fireEvent.click(within(rep).getByRole('button', { name: '填写资料' }));
    fireEvent.change(within(rep).getByLabelText('Company Name'), { target: { value: 'EU Safety SRL' } });
    fireEvent.change(within(rep).getByLabelText('EU Postal Address'), { target: { value: 'Bucharest, Romania' } });
    fireEvent.change(within(rep).getByLabelText('Email'), { target: { value: 'safety@example.eu' } });
    fireEvent.click(within(rep).getByRole('button', { name: '收起编辑' }));

    expect(within(rep).getByText('EU Safety SRL · Bucharest, Romania · safety@example.eu')).toBeTruthy();
    expect(within(rep).getByText('资料完整')).toBeTruthy();
    expect(within(rep).queryByRole('textbox', { name: 'Company Name' })).toBeNull();
  });

  it('显示默认尺寸和独立勾选的合规标志', async () => {
    render(<GPSRLabelTab product={null}/>);
    expect((screen.getByLabelText('打印尺寸') as HTMLSelectElement).value).toBe('70x80');
    expect(screen.queryByRole('group', { name: '出纸方向' })).toBeNull();
    expect(screen.queryByRole('button', { name: '0° · 纵向' })).toBeNull();
    expect(screen.queryByRole('button', { name: '90° · 横向' })).toBeNull();
    const ce = screen.getByRole<HTMLInputElement>('checkbox', { name: 'CE 标志' });
    const age = screen.getByRole<HTMLInputElement>('checkbox', { name: '0-3岁儿童警示标志' });
    const warning = screen.getByRole<HTMLInputElement>('checkbox', { name: '塑料袋防窒息警示 (RO/BG/HU)' });
    const weee = screen.getByRole<HTMLInputElement>('checkbox', { name: 'WEEE 垃圾桶回收标志' });
    expect([ce.checked, age.checked, warning.checked, weee.checked]).toEqual([false, false, true, false]);
    expect(screen.getByText('仅限需强制 CE 认证类目勾选，纺织/普通日用品切勿误贴')).toBeTruthy();
    fireEvent.click(ce);
    fireEvent.click(weee);
    fireEvent.click(warning);
    expect([ce.checked, age.checked, warning.checked, weee.checked]).toEqual([true, false, false, true]);
    expect((screen.getByRole('button', { name: /一键下载热敏打印 PDF/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '下载 PNG 图片' }) as HTMLButtonElement).disabled).toBe(true);
    await screen.findByRole('alert');
  });

  it('把 eMAG 商品名导入中文字段并可清空产品信息', async () => {
    const product = { productId: 'P1', url: 'https://www.emag.ro/pd/P1/', title: '蓝牙耳机', imageUrl: null, priceRon: null,
      sellerName: null, isEmagSeller: null, otherOfferCount: null, brandName: null, breadcrumbs: null,
      lowestOtherOfferRon: null, sources: {}, missingFields: [], capturedAt: 0 };
    render(<GPSRLabelTab product={product}/>);
    fireEvent.click(screen.getByRole('button', { name: '从当前商品导入' }));
    await waitFor(() => expect((screen.getByLabelText('商品原始品名') as HTMLInputElement).value).toBe('蓝牙耳机'));
    fireEvent.click(screen.getByRole('button', { name: '清空重填' }));
    expect((screen.getByLabelText('商品原始品名') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('产品编号') as HTMLInputElement).value).toBe('');
  });

  it('点击翻译后填充三语结果且保留逐项编辑', async () => {
    const translations = { zh: '蓝牙耳机', ro: 'Căști Bluetooth', bg: 'Bluetooth слушалки', hu: 'Bluetooth fülhallgató' };
    vi.stubGlobal('chrome', { runtime: { sendMessage: async () => ({ ok: true, data: translations }) } });
    render(<GPSRLabelTab product={null}/>);
    fireEvent.change(screen.getByLabelText('商品原始品名'), { target: { value: '蓝牙耳机' } });
    fireEvent.click(screen.getByRole('button', { name: '翻译并生成三语品名' }));
    await waitFor(() => expect((screen.getByLabelText('罗马尼亚语 · RO') as HTMLInputElement).value).toBe('Căști Bluetooth'));
    expect((screen.getByLabelText('保加利亚语 · BG') as HTMLInputElement).value).toBe('Bluetooth слушалки');
    expect((screen.getByLabelText('匈牙利语 · HU') as HTMLInputElement).value).toBe('Bluetooth fülhallgató');
    fireEvent.change(screen.getByLabelText('罗马尼亚语 · RO'), { target: { value: 'Căști modificate' } });
    expect((screen.getByLabelText('罗马尼亚语 · RO') as HTMLInputElement).value).toBe('Căști modificate');
  });

  it('保存 12 位商品码并启用 PDF 下载，同时渲染条码与说明书二维码', async () => {
    const { container } = render(<GPSRLabelTab product={null}/>);
    for (const title of ['欧盟责任人 · EU REP', '制造商 · Manufacturer']) {
      const section = screen.getByRole('heading', { name: title }).closest('section')!;
      fireEvent.click(within(section).getByRole('button', { name: /填写资料|编辑详情/ }));
    }
    const values: Record<string, string> = {
      '商品原始品名': '蓝牙耳机',
      '罗马尼亚语 · RO': 'Căști Bluetooth',
      '保加利亚语 · BG': 'Bluetooth слушалки',
      '匈牙利语 · HU': 'Bluetooth fülhallgató',
      '产品编号': 'B003',
      '产品材质': 'plastic',
      'EU Postal Address': 'EU Street 1, Bucharest',
      'Production Address': 'Building 2, Shenzhen, China',
    };
    Object.entries(values).forEach(([label, value]) => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
    const companyNames = screen.getAllByLabelText('Company Name');
    fireEvent.change(companyNames[0], { target: { value: 'EU Safety SRL' } });
    fireEvent.change(companyNames[1], { target: { value: 'Shenzhen Audio Co Ltd' } });
    const emails = screen.getAllByLabelText('Email');
    fireEvent.change(emails[0], { target: { value: 'safety@example.eu' } });
    fireEvent.change(emails[1], { target: { value: 'factory@example.cn' } });
    fireEvent.change(screen.getByLabelText(/EAN \/ UPC 商品码/), { target: { value: '753758108612' } });
    fireEvent.change(screen.getByLabelText(/说明书 \/ 安全声明 URL/), { target: { value: 'https://example.com/manual.pdf' } });

    const download = screen.getByRole('button', { name: /一键下载热敏打印 PDF/ });
    await waitFor(() => expect((download as HTMLButtonElement).disabled).toBe(false), {
      onTimeout: (error) => new Error(`${error.message}\n${[...container.querySelectorAll('[role="alert"]')].map((item) => item.textContent).join('\n')}`),
    });
    expect((screen.getByRole('button', { name: '下载 PNG 图片' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByLabelText('Code 128 条码预览').querySelector('g rect')).toBeTruthy();
    expect(screen.getByText('非标准 GS1 EAN-13，仅作内部批次追溯用，不可直接用于平台条码刊登')).toBeTruthy();
    expect(container.querySelectorAll('.gpsr-preview-paper path[shape-rendering="crispEdges"]')).toHaveLength(2);
    await flushStorage();
    expect(JSON.parse(localStorage.getItem('emag:v1:gpsrLabel.draft')!).value.ean13).toBe('753758108612');
    fireEvent.change(screen.getByLabelText(/EAN \/ UPC 商品码/), { target: { value: '5901234123457' } });
    expect(screen.queryByText(/非标准 GS1 EAN-13/)).toBeNull();
  });
});

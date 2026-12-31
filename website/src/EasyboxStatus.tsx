import { checkEasyboxFit } from '../../plugin/src/utils/easybox';
import { amount, type Fees } from './fees';

const compartments = { small: '小格', medium: '中格', large: '大格' };

export function EasyboxStatus({ values }: { values: Fees }) {
  if (values.market !== 'RO') return null;
  const fit = checkEasyboxFit(
    amount(values.length) * 10, amount(values.width) * 10, amount(values.height) * 10, amount(values.weight),
  );
  return <div className="locker-fit">Easybox 自提柜
    <div><span className={fit === 'oversize' || fit === 'incomplete' ? fit : 'fits'}>
      {fit === 'incomplete' ? '待补充重量和尺寸' : fit === 'oversize' ? '超出规格或 20 kg 限重'
        : `可进 Easybox（${compartments[fit]}）`}
    </span></div>
  </div>;
}

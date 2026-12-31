import runtimeConfig from '../../plugin/src/config/fbe-runtime.json';

export function FbeRateTable() {
  return <section className="section-wrap tool-article fbe-reference">
    <h2>RO FBE 常见档位速查表</h2>
    <p>三边按从长到短排列。表中仅列各档首个重量段，超出后请用上方计算器查价。</p>
    <div>
      <table aria-label="RO FBE 常见档位">
        <thead><tr><th>档位</th><th>三边上限（cm）</th><th>首档上限（g）</th><th>首档履约费（RON）</th></tr></thead>
        <tbody>{runtimeConfig.fbe_plc_bands.map(band => {
          const [weightLimit, fee] = band.weights[0];
          const sides = [band.length_mm, band.width_mm, band.height_mm].map(side => side / 10);
          return <tr key={band.plc}><th scope="row">{band.plc}</th><td>{sides.join(' × ')}</td>
            <td>{weightLimit}</td><td>{fee.toFixed(2)}</td></tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

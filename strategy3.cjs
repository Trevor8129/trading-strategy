(function () {
  'use strict';

  const minimumBars = 125;
  const method = '策略 3 · 三维买卖法';
  const weights = {buy:[45,30,10,15],sell:[45,30,10,15],intradayBuy:[60,10,10,20]};
  const thresholds = {buy:[55,65,75],sell:[80]};
  const exitSummary = '卖分达到 80 减半，减半后再到 80 清仓';
  const defaultMAs = [20,60,120];
  const positionModes = {flat:0, light:0.3, base:0.5, raised:0.75, full:1,
    reduced:0.5, reducedFromHalf:0.25, reducedFromLight:0.15, reducedFromRaised:0.375};

  function average(bars, i, count) {
    const start = i-count+1;
    if (start<0) return NaN;
    let sum = 0;
    for (let n=start;n<=i;n++) sum+=bars[n][4];
    return sum/count;
  }

  function relativeVolume(bars, i) {
    if (i<20) return null;
    const volumes = bars.slice(i-20,i).map(bar=>bar[5]).sort((a,b)=>a-b);
    const median = (volumes[9]+volumes[10])/2;
    return median>0 ? bars[i][5]/median : null;
  }

  function candleAt(bar, prior) {
    const [,open,high,low,close] = bar;
    const range = high-low;
    const bullish = close>open;
    const bearish = close<open;
    const bullishEngulf = bullish && prior[4]<prior[1] && open<=prior[4] && close>=prior[1];
    const bearishEngulf = bearish && prior[4]>prior[1] && open>=prior[4] && close<=prior[1];
    return {bullish,bearish,bullishEngulf,bearishEngulf,range,
      body:range ? Math.abs(close-open)/range : 0,
      upper:range ? (high-Math.max(open,close))/range : 0,
      lower:range ? (Math.min(open,close)-low)/range : 0,
      pos:range ? (close-low)/range : 0.5,
      change:close/prior[4]-1};
  }

  function movingAverages(bars, i) {
    const [, , high, low, close] = bars[i];
    const prior = bars[i-1][4];
    const avg = (n,lag=0)=>average(bars,i-lag,n);
    const ma5 = avg(5), ma10 = avg(10), ma20 = avg(20);
    const prev5 = avg(5,1), prev10 = avg(10,1), prev20 = avg(20,1);
    const rising20 = ma20>prev20;
    const crossesUp = (line,oldLine)=>close>line && prior<=oldLine;
    const holds = (line,oldLine)=>low<=line && high>=line && close>=line && prior>=oldLine;
    const pullback = holds(ma5,prev5) || holds(ma10,prev10);
    const bullishPullback = ma10>ma20 && rising20 && pullback;
    const breakout = crossesUp(ma20,prev20) || crossesUp(ma10,prev10) || crossesUp(ma5,prev5);
    const aboveMa10TwoDays = close>ma10 && prior>prev10;
    return {ma5,ma10,ma20,prev20,rising20,pullback,bullishPullback,breakout,aboveMa10TwoDays,close,prior};
  }

  // Each dimension uses one matching row. Scores use the midpoint of any range.
  function candleScore(k, ma, ratio) {
    if (!k.range) return [0,0,'一字线'];
    if ((k.upper>=0.40 && k.pos<=0.35) || k.bearishEngulf ||
        (k.bearish && k.body>=0.50 && ratio!==null && ratio>=1.25)) {
      return [-7.5,22.5,'长上影、阴包阳或放量长阴'];
    }
    if (k.bullish && k.body>=0.50 && k.upper<=0.25 && k.lower<=0.25 && k.pos>=0.70) {
      return [23.5,-2.5,'强阳线'];
    }
    if (k.bullish && k.body>=0.30 && k.body<=0.50 && k.upper<=0.35 && k.pos>=0.60) {
      return [18,0,'中阳线'];
    }
    if (k.lower>=0.30 && k.pos>=0.60) return [13,1.5,'带下影止跌'];
    if (k.bullish && k.body>=0.10 && k.body<0.30) return [9.5,2,'普通小阳'];
    if (k.bearish && (k.change>0 || (k.body<0.30 && ma.pullback &&
        ratio!==null && ratio<0.85 && k.change>-0.015))) {
      return [6,4.5,'假阴或缩量回踩小阴'];
    }
    if (k.body<=0.10 && k.upper<0.45 && k.lower<0.45) return [4,8,'十字星'];
    if (k.bearish && k.body>=0.30 && k.body<=0.50 && k.pos<=0.40) return [0,16.5,'中阴线'];
    if (k.bearish && k.body>=0.10 && k.body<0.30) return [1.5,12,'普通阴线'];
    return [0,0,'无对应形态'];
  }

  function aggressiveAverages(bars,i,ma) {
    const ma60=average(bars,i,60), ma120=average(bars,i,120);
    const prev5=average(bars,i-1,5);
    const cross60=ma.ma5>ma60 && prev5<=average(bars,i-1,60);
    const cross20=ma.ma5>ma.ma20 && prev5<=ma.prev20;
    return {
      ma60,
      rising60:ma60>=average(bars,i-5,60),
      cross:cross60 ? 'MA5 上穿 MA60' : cross20 ? 'MA5 上穿 MA20' : '',
      longConfirmed:ma.close>ma120 && ma.prior>average(bars,i-1,120) && ma120>average(bars,i-5,120)
    };
  }

  function aggressiveMaScore(ma,long) {
    const short=(ma.close>ma.ma5 ? 5 : 0)+(ma.close>ma.ma10 && ma.ma5>ma.ma10 ? 5 : 0);
    const medium=ma.close>ma.ma20 ? 12+(ma.rising20 ? 8 : 0) : 0;
    const swing=ma.close>long.ma60 ? 15+(long.rising60 ? 5 : 0)+(ma.ma20>long.ma60 ? 5 : 0) : 0;
    const buy=short+medium+swing;
    let sell=0, sellNote='收盘守住短期均线';
    if (ma.close<long.ma60 && !long.rising60 && ma.close<ma.ma20) {
      sell=55;
      sellNote='跌破 MA20，且收盘低于走弱的 MA60';
    } else if (ma.close<ma.ma20) {
      sell=ma.rising20 ? 37 : 48;
      sellNote=ma.rising20 ? '收盘低于上行 MA20' : '收盘低于走平或下行的 MA20';
    } else if (ma.close<ma.ma10 && ma.close<ma.ma5) {
      sell=25;
      sellNote='收盘低于 MA5 和 MA10';
    } else if (ma.close<ma.ma5 || ma.close<ma.ma10) {
      sell=12;
      sellNote='收盘低于一条短期均线';
    }
    const buyNote='短线 '+short+'/10 · MA20 '+medium+'/20 · MA60 '+swing+'/25';
    return [buy,sell,buyNote,sellNote];
  }

  function volumeScore(ratio, k, ma) {
    if (ratio===null) return [0,0,'量比待确认'];
    if (ratio>=2 && k.pos<=0.40 && (k.bearish || k.upper>=0.40)) {
      return [-10,33,'天量见顶或放量砸盘'];
    }
    if (ratio>=1.25 && ratio<=2 && k.pos<=0.50) return [-4.5,27.5,'明显放量下跌或滞涨'];
    if (ma.breakout && ratio>=1.30 && ratio<=2.20 && k.bullish && k.pos>=0.60) {
      return [33,-2.5,'温和放量突破'];
    }
    if (ma.bullishPullback && ratio<0.75) return [30,1.5,'极致缩量回踩'];
    if (ratio>2.50 && k.bullish && k.body>=0.50) return [22,6.5,'巨量脉冲阳线'];
    if ((ratio>=1.15 && ratio<=1.30 && k.bullish) ||
        (ma.pullback && ratio>=1.25 && k.bullishEngulf)) return [26,0,'健康放量或放量反包'];
    if (ratio>=0.85 && ratio<1.15 && k.bullish) return [17.5,2,'平量上行'];
    if (ma.breakout && ratio<0.85) return [7.5,12,'缩量上穿均线'];
    if (ratio<0.80 && k.bearish && k.body<0.30 && k.change<0 && k.change>-0.02) {
      return [6,6,'缩量小回调'];
    }
    if (ratio>=0.90 && ratio<1.25 && k.bearish) return [0,18,'平量阴跌'];
    return [0,0,'无对应量价状态'];
  }

  function nextAtr(bars, j, atr) {
    const high=bars[j][2], low=bars[j][3], prior=bars[j-1][4];
    const tr=Math.max(high,prior)-Math.min(low,prior);
    return j<=14 ? atr+tr/14 : (13*atr+tr)/14;
  }

  function priorAtr(bars,i) {
    let atr=0;
    for (let j=1;j<i;j++) atr=nextAtr(bars,j,atr);
    return atr;
  }

  function pullbackDepth(bars, i, atr) {
    const peak = Math.max(...bars.slice(i-20,i).map(bar=>bar[4]));
    const drop = Math.max(0,peak-bars[i][4]);
    // Wilder ATR through yesterday. The current range cannot move the thresholds.
    return {fraction:drop/peak,units:atr>0 ? drop/atr : 0};
  }

  function totalScore(dimensions) {
    const rawTotal = Math.round(dimensions.reduce((sum,d)=>sum+d.score,0)*100)/100;
    return {dimensions,rawTotal,total:Math.max(0,Math.min(100,rawTotal))};
  }

  function scoreAt(bars, i, atr, {intraday=false,volumeRatio}={}) {
    if (i<minimumBars-1) return null;
    const k = candleAt(bars[i],bars[i-1]);
    const ma = movingAverages(bars,i);
    const ratio = volumeRatio ?? relativeVolume(bars,i);
    const long=aggressiveAverages(bars,i,ma);
    const buyWeights = intraday ? weights.intradayBuy : weights.buy;
    const rows = [
      {name:'日均线',baseMax:55,points:aggressiveMaScore(ma,long)},
      {name:'成交量',baseMax:35,points:volumeScore(ratio,k,long.cross ? {...ma,breakout:true} : ma)},
      {name:'K 线',baseMax:25,points:candleScore(k,ma,ratio)}
    ];
    function side(index) {
      return rows.map(({name,baseMax,points},i)=>{
        const max=(index===0 ? buyWeights : weights.sell)[i];
        const note=index===1 ? points[3] ?? points[2] : points[2];
        return {name,max,score:Math.round(points[index]*max/baseMax*100)/100,
          note:name==='成交量' && ratio!==null ? note+' · '+ratio.toFixed(3)+'×' : note};
      });
    }
    const trend = ma.rising20 && ma.close>ma.ma20;
    const aligned = ma.ma10>ma.ma20;
    const newHigh = ma.close>Math.max(...bars.slice(i-20,i).map(bar=>bar[2]));
    const yesterdayAtr = atr ?? priorAtr(bars,i);
    const depth = pullbackDepth(bars,i,yesterdayAtr);
    const stabilized = k.pos>=0.5 && (k.bullish || ma.close>ma.prior);
    const heavySelling = k.bearish && ratio>=1.25 && k.pos<=1/3;
    const waitingForMa10 = depth.units>=3 && !ma.aboveMa10TwoDays;
    let atrBuyPoints = 0;
    let atrBuyNote = yesterdayAtr>0 ? '回踩不足 1 ATR' : 'ATR 暂不可用';
    if (depth.units>=1) {
      const extent = '从前 20 日最高收盘价回踩 '+depth.units.toFixed(2)+' ATR';
      if (waitingForMa10) {
        atrBuyNote = extent+'，等待连续两日收在 MA10 上方';
      } else if (trend && aligned && stabilized && !heavySelling) {
        atrBuyPoints = depth.units>=2 ? 15 : 10;
        atrBuyNote = extent+'，上行趋势中收盘企稳';
      } else {
        atrBuyNote = extent+'，趋势或企稳条件未满足';
      }
    }
    const entry=long.cross && ma.close>ma.ma20 && ratio>=1.15 && k.bullish && k.pos>=0.60
      ? long.cross : '';
    const atrBuyMax=buyWeights[3];
    const buy = totalScore([...side(0),{name:'ATR 回撤',max:atrBuyMax,
      score:Math.round(atrBuyPoints*atrBuyMax/15*100)/100,note:atrBuyNote}]);
    return {buy,sell:totalScore(side(1)),close:ma.close,pullback:ma.pullback,ratio,
      trend,newHigh,aligned,ma20:ma.ma20,rising20:ma.rising20,
      atr:yesterdayAtr,depth,stabilized,heavySelling,waitingForMa10,
      aggressive:{entry,longConfirmed:long.longConfirmed}};
  }

  function assess(scores, position) {
    const tracking = position.held && position.trackHighestClose!==false;
    position.highestClose = tracking ? Math.max(position.highestClose ?? scores.close,scores.close) : null;
    const units = tracking && scores.atr>0 ? (position.highestClose-scores.close)/scores.atr : null;
    let points = 0;
    if (units>=3) points = 15;
    else if (units>=2.5) points = 10;
    else if (units>=2) points = 5;
    let note = '空仓';
    if (position.held) {
      note = '填写有对应日线的首次建仓日期';
      if (tracking) note = units===null ? 'ATR 暂不可用' : '从持仓最高收盘价回撤 '+units.toFixed(2)+' ATR';
    }
    const atrDimension = {name:'ATR 回撤',max:weights.sell[3],score:points,note};
    const sell = totalScore([...scores.sell.dimensions.filter(d=>d.name!==atrDimension.name),atrDimension]);
    const result = {...scores,sell};
    return {...result,trade:decideTrade(result,position),target:position.target,
      risk:{atrReference:tracking && scores.atr>0 ? position.highestClose-3*scores.atr : null}};
  }

  function decide(scores, position) {
    return assess(scores,position).trade;
  }

  function decideTrade(scores, position) {
    const {buy,sell,close,rising20,aggressive} = scores;
    const order = (action,fraction,reason)=>({action,fraction,reason,method});
    const validCost = Number.isFinite(position.costBasis) && position.costBasis>0;
    if (position.held && sell.total>=thresholds.sell[0]) {
      return position.reduced
        ? order('sell',1,'减半后卖出评分再次达到 80 分，清仓')
        : order('sell',0.5,'卖出评分达到 80 分，减半');
    }
    if (scores.waitingForMa10 && position.target<1) {
      return order('hold',0,'回撤达到 3 ATR，等待连续两日收在 MA10 上方');
    }
    if (!position.held) {
      const pullbackHeld = scores.pullback && scores.stabilized;
      if (rising20 && scores.aligned && (pullbackHeld || scores.newHigh)) {
        return order('buy',0.5,scores.newHigh ? 'MA20 上行且 MA10 在其上，收盘突破前 20 日高点，建至半仓'
          : 'MA20 上行且 MA10 在其上，回踩企稳，建至半仓');
      }
    }
    const profitable = position.held && validCost && close>position.costBasis;
    const dip = profitable && scores.trend && scores.aligned &&
      scores.depth?.units>=1 && !scores.heavySelling;
    const confirmed = scores.aligned && buy.total>=thresholds.buy[2] && (scores.pullback || scores.newHigh)
      && aggressive.longConfirmed;
    const fullSignal = confirmed && scores.stabilized;
    if (dip && !fullSignal) {
      const {fraction,units}=scores.depth;
      const reason='回调 '+(100*fraction).toFixed(1)+'%（'+units.toFixed(2)+' ATR）';
      if (!scores.stabilized) return order('hold',0,reason+'，等待止跌');
      const target=units>=2 ? 0.75 : 0.5;
      if (position.target<target) return order('buy',target,reason+'，浮盈且止跌，分批加仓');
      return order('hold',0,reason+'，已达到本档仓位');
    }
    if (position.target>=1) return order('hold',0,'已满仓');
    if (position.held && !validCost) return order('hold',0,'填写持仓成本后判断能否加仓');
    if (position.held && !profitable) return order('hold',0,'持仓尚无浮盈，暂停加仓');
    if (profitable && scores.trend && confirmed && !scores.heavySelling) {
      return order('buy',1,'浮盈、趋势确认，且连续两日收盘守住上行 MA120，可补至满仓');
    }
    if (scores.trend && !scores.heavySelling && buy.dimensions[1].score>0 && buy.total>=thresholds.buy[1]) {
      const target=buy.total>=thresholds.buy[2] && position.held ? 0.75 : 0.5;
      if (target>position.target) {
        return order('buy',target,target===0.75 ? '浮盈且买入评分达到 75 分，补至七成半' : '收盘高于上行 MA20，买入评分达到 65 分，补至半仓');
      }
    }
    if (position.target<0.3 && aggressive.entry && buy.total>=thresholds.buy[0]) {
      return order('buy',0.3,aggressive.entry+'，量比至少 1.15 倍，买入评分达到 55 分，补至三成仓');
    }
    return order('hold',0,'等待放量上穿或趋势加仓条件');
  }

  function applyFill(position, order, open) {
    if (order.action==='buy') {
      const value = position.shares*open;
      const spend = Math.min(position.cash,(position.cash+value)*order.fraction-value);
      if (spend<=1e-10) {
        position.target = Math.max(position.target,order.fraction);
        return;
      }
      const quantity = spend/open;
      if (!position.held) position.highestClose = null;
      position.costBasis = ((position.costBasis||0)*position.shares+spend)/(position.shares+quantity);
      position.shares+=quantity;
      position.cash-=spend;
      position.target=order.fraction;
      position.held=true;
      position.reduced=false;
    } else if (order.action==='sell' && position.held) {
      const quantity = position.shares*order.fraction;
      position.cash+=quantity*open;
      position.shares-=quantity;
      position.held=position.shares>0;
      position.reduced=position.held;
      position.target*=1-order.fraction;
      if (!position.held) {
        position.costBasis=null;
        position.highestClose=null;
      }
    }
  }

  function analyze(bars, options={}, intraday=false, volumeRatio) {
    if (bars.length<minimumBars) return null;
    const last = bars.length-1;
    if (Object.hasOwn(positionModes,options.mode)) {
      const target = positionModes[options.mode];
      const score = scoreAt(bars,last,undefined,{intraday,volumeRatio});
      const reduced = options.mode.startsWith('reduced');
      const first = target>0 && options.entryDate ? bars.findIndex(bar=>bar[0]===options.entryDate) : -1;
      let highestClose = null;
      if (first>=0) {
        for (let i=first;i<=last;i++) highestClose=Math.max(highestClose ?? bars[i][4],bars[i][4]);
      }
      return assess(score,{target,held:target>0,reduced,costBasis:options.cost,
        highestClose,trackHighestClose:first>=0});
    }
    return replay(bars,{intraday,volumeRatio})?.result ?? null;
  }

  function replay(bars,{intraday=false,volumeRatio,trace=false}={}) {
    if (bars.length<minimumBars) return null;
    const start = minimumBars-1, last = bars.length-1;
    const position={cash:1,shares:0,target:0,held:false,reduced:false,costBasis:null};
    const fills = [], equity = [];
    let result;
    let atr=priorAtr(bars,start);
    for (let i=start;i<=last;i++) {
      if (result) {
        const before = position.shares;
        applyFill(position,result.trade,bars[i][1]);
        if (trace && before!==position.shares) fills.push({index:i,action:result.trade.action,price:bars[i][1]});
      }
      result=assess(scoreAt(bars,i,atr,{intraday,volumeRatio:i===last?volumeRatio:undefined}),position);
      if (trace) equity.push(position.cash+position.shares*bars[i][4]);
      atr=nextAtr(bars,i,atr);
    }
    return {result,fills,equity,start,fee:0};
  }

  function analyzeIntraday(bars, partial, ratio, options={}) {
    if (!Number.isFinite(ratio) || ratio<0 || !bars.length || bars.at(-1)[0]>=partial[0]) return null;
    return analyze([...bars,partial],options,true,ratio);
  }

  const api = {minimumBars,aggressiveMinimumBars:minimumBars,average,relativeVolume,scoreAt,assess,decide,applyFill,
    analyze,analyzeIntraday,replay,weights,thresholds,exitSummary,defaultMAs};
  if (typeof module==='object') module.exports=api;
  else window.strategy3=api;
})();

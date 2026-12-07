importScripts('scenarios-engine.js');
self.onmessage = ({data}) => {
  try {
    const {games,overrides,options,cachedBaseline}=data;
    if(options.count>10000){
      const previewBase=cachedBaseline||LedgeScenarios.simulate(games,{}, {...options,count:2000});
      const preview=LedgeScenarios.simulate(games,overrides,{...options,count:2000});
      self.postMessage({type:'preview',baseline:previewBase,custom:preview});
    }
    // Common random seed reduces noise when comparing default and edited projections.
    const baseline=cachedBaseline||LedgeScenarios.simulate(games,{},options);baseline.requestedCount=options.count;
    self.postMessage({type:'baseline',result:baseline});
    const custom=Object.keys(overrides).length?LedgeScenarios.simulate(games,overrides,options):baseline;
    self.postMessage({type:'complete',baseline,custom});
  } catch(e) {self.postMessage({type:'error',message:e.message});}
};

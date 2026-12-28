export const normalizePOSWorkMetadata = (draft:any) => ({
  workOrderShortName:String(draft?.workOrderShortName||''),
  selectedWorkAreas:Array.isArray(draft?.selectedWorkAreas)?draft.selectedWorkAreas.filter((area:unknown):area is string=>typeof area==='string'):[],
  structureSpecs:{
    dimensions:String(draft?.structureSpecs?.dimensions||''),
    structureType:String(draft?.structureSpecs?.structureType||''),
    materials:String(draft?.structureSpecs?.materials||''),
    notes:String(draft?.structureSpecs?.notes||''),
  },
  installNotes:String(draft?.installNotes||''),
  saveLocationToCustomer:draft?.saveLocationToCustomer!==false,
  clientBriefHtml:String(draft?.clientBriefHtml||'<p></p>'),
});

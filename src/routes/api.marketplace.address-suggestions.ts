import {createFileRoute} from "@tanstack/react-router";

type PhotonFeature={
 properties?:Record<string,unknown>;
 geometry?:{coordinates?:number[]};
};
function text(value:unknown){return typeof value==="string"?value.trim():"";}

export const Route=createFileRoute("/api/marketplace/address-suggestions")({
 server:{handlers:{GET:async({request})=>{
  const url=new URL(request.url);
  const query=(url.searchParams.get("q")??"").trim();
  const country=(url.searchParams.get("country")??"").toUpperCase();
  if(query.length<3||query.length>120||!(/^[A-Z]{2}$/.test(country))){
   return Response.json({suggestions:[]},{headers:{"Cache-Control":"no-store"}});
  }
  const target=new URL("https://photon.komoot.io/api/");
  target.searchParams.set("q",query);
  target.searchParams.set("limit","6");
  target.searchParams.set("lang","fr");
  try{
   const response=await fetch(target,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw new Error("GEOCODER_UNAVAILABLE");
   const payload=await response.json() as {features?:PhotonFeature[]};
   const suggestions=(payload.features??[]).flatMap((feature)=>{
    const p=feature.properties??{};
    const countryCode=text(p.countrycode).toUpperCase();
    if(countryCode&&countryCode!==country)return [];
    const name=text(p.name);
    const street=text(p.street);
    const house=text(p.housenumber);
    const city=text(p.city)||text(p.town)||text(p.village)||text(p.county);
    const region=text(p.state);
    const postalCode=text(p.postcode);
    const countryName=text(p.country);
    const line1=[house,street||name].filter(Boolean).join(" ").trim();
    const label=[line1,city,region,countryName].filter(Boolean).join(", ");
    const coordinates=feature.geometry?.coordinates??[];
    const longitude=Number(coordinates[0]);
    const latitude=Number(coordinates[1]);
    if(!line1||!label||!Number.isFinite(latitude)||!Number.isFinite(longitude))return [];
    return [{label,line1,city,region,postalCode,countryCode:countryCode||country,latitude,longitude}];
   });
   const unique=[...new Map(suggestions.map(s=>[s.label.toLowerCase(),s])).values()].slice(0,6);
   return Response.json({suggestions:unique},{headers:{"Cache-Control":"public,max-age=300,stale-while-revalidate=600","Vary":"Accept"}});
  }catch{
   return Response.json({suggestions:[],error:"GEOCODER_UNAVAILABLE"},{status:200,headers:{"Cache-Control":"no-store"}});
  }
 }}}
});
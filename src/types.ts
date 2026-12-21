export type User = { id:number; name:string; email:string; role:string; store_id?:number; permissions?:string[]; hidden_menus?:string[]; profile_id?:number|null; profile_name?:string|null; store_scoped?:boolean };
export type Lookups = { customers:any[]; users:any[]; stores:any[]; queues:string[]; technicianQueues?:any[]; statuses:string[]; priorities:string[]; paymentTypes:string[]; vendors:string[]; partners:string[]; teams:string[]; intakeSources:string[]; serviceTypes?:string[]; errorCodes?:string[]; carriers?:string[]; masterData?:any[]; settable_statuses?:string[]; settable_queues?:string[] };
export type Activity = {
  id:number; customer_id?:number; customer_name?:string; contact_name?:string; customer_email?:string; customer_phone?:string;
  serial_number?:string; customer_reference?:string; vendor?:string; product?:string; task:string; payment_type:string;
  queue:string; status:string; priority:string; assigned_to?:number; assigned_name?:string; closed:boolean; intake_source:string;
  created_at:string; updated_at:string; street?:string; postal_code?:string; city?:string; policy_no?:string;
  delivery_contact?:string; delivery_address?:string; warranty_until?:string;
  events?:any[]; parts?:any[]; quotes?:any[]; documents?:any[]; messages?:any[];
  total_count?:number; [key:string]:any;
};

const {chromium, request}=require('playwright');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const titleMap=require('../../frontend/src/api/nutrition-titles.json').meals;
const url='http://127.0.0.1:5173';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const mobile=process.argv.includes('--mobile');
 const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:1000}});
 page.setDefaultTimeout(20000);
 page.on('pageerror',e=>console.error(e.message));
 try {
 const email='nutrition-v7-'+randomUUID()+'@example.invalid',password=randomUUID();
 const api=await request.newContext({baseURL:url+'/api/'});
 let headers={};
 async function call(method,path,data){
   const r=await api.fetch(path,{method,data,headers});
   assert(r.ok(),path+' '+r.status());return r.json()
 }
 const reg=await call('POST','auth/register',{display_name:'Thử nghiệm V7',email,password});
 await call('POST','auth/verify-email',{email,code:reg.verification_demo_code});
 const login=await call('POST','auth/login',{email,password});
 headers={Authorization:'Bearer '+login.token};
 const extra=process.argv.includes('--likes');
 const anonymous=process.argv.includes('--no-learning');
 const birth=new Date();birth.setFullYear(birth.getFullYear()-(extra?40:25));
 await call('PUT','profile',{date_of_birth:birth.toISOString().slice(0,10),sex_for_equation:extra?'female':'male',activity_level:'inactive',resistance_training:extra?true:undefined});
 await call('POST','measurements',{height_cm:extra?168:174,weight_kg:extra?80.9:60,measurements_confirmed:true});
 await call('POST','goals',{domain:'nutrition',goal_type:extra?'gain_muscle':'maintain'});
 await call('PUT','nutrition/profile',{healthy_adult_confirmed:true,pregnant_or_breastfeeding:false,eating_disorder_or_unexplained_weight_change:false});
 await call('PUT','nutrition/preferences',{liked_items:extra?['food:208184','food:3316']:['food:48788'],excluded_items:extra?['food:48704','food:49829']:['food:48540']});
 console.log('PASS setup');
 await page.goto(url+'/de-xuat/dinh-duong');
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await click('Đăng nhập để tạo thực đơn');
 await page.locator('.auth-form input[type=email]').fill(email);
 await page.locator('.auth-form input[type=password]').fill(password);
 await page.locator('.auth-form button[type=submit]').click();
 await page.getByLabel(/xác nhận mình là người trưởng thành/).check();
 await page.getByLabel(/Dùng phản hồi của tôi/).setChecked(!anonymous);
 if(!extra){
  await click('Tạo thực đơn');
  await page.getByRole('alert').getByText(/Vui lòng chọn Có hoặc Không/).waitFor();
  await page.getByLabel('Tập kháng lực').selectOption('no');
 }
 async function generate(){
  const pending=page.waitForResponse(r=>r.url().endsWith('/api/recommendations/nutrition')&&r.request().method()==='POST',{timeout:120000});
  await click('Tạo thực đơn');
  const response=await pending;assert(response.ok(),'recommend '+response.status());
  const o=await response.json();
  console.log(o.execution_status,o.validation_snapshot?.selection);
  assert.equal(o.execution_status,'passed');
  assert(o.validation_snapshot.selection);
  assert(o.validation_snapshot.passes_v3_day_checks);
  const foods=o.plan.meals.flatMap(m=>m.items.map(i=>i.source_food_ref));
  if(extra)assert(foods.includes('208184')&&foods.includes('3316')&&!foods.includes('48704')&&!foods.includes('49829'));
  else assert(foods.includes('48788')&&!foods.includes('48540'));
  const heading=page.getByRole('heading',{name:'Thực đơn đề xuất'});
  await heading.waitFor();
  await page.waitForFunction(()=>document.querySelector('#nr-result-heading').getBoundingClientRect().top<230);
  assert.equal(await page.locator('.nr-meals:visible').count(),1);
  assert.equal(await page.locator('.nr-photo img').count(),o.plan.meals.length);
  for(const pic of await page.locator('.nr-photo img').all()){
    await pic.scrollIntoViewIfNeeded();
    await pic.evaluate(img=>img.decode());
    assert(await pic.evaluate(img=>img.naturalWidth>0));
  }
  await heading.scrollIntoViewIfNeeded();
  for (const [index,meal] of o.plan.meals.entries()) {
   const expected=titleMap[String(Math.abs(Number(meal.source_meal_ref)))];
   if(expected)assert.equal(await page.locator('.nr-meal h3').nth(index).innerText(),expected);
  }
  if(mobile)assert(await page.locator('.nr-meals').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(mobile)await page.screenshot({path:'.local/v7-mobile.png'});
  assert.equal(await page.getByText('So sánh cách đề xuất').count(),0);
  return o
 }
 const first=await generate();
 if(extra){
   assert.equal(first.validation_snapshot.selection.retry_reason,'missing_like');
   assert.equal(first.validation_snapshot.selection.selected,'rule');
   await page.screenshot({path:'.local/v7-two-likes.png',fullPage:true});
   console.log('PASS recovered both likes');return;
 }
 const pair=first.validation_snapshot.meal_swaps[0];
 assert(pair,'missing swap');
 await page.getByRole('button',{name:'Đổi bữa',exact:true}).first().click();
 const swapTitle = titleMap[String(Math.abs(pair.b))];
 if(swapTitle)assert.equal(await page.locator('.nr-swap h3').innerText(),swapTitle);
 const requested=page.waitForResponse(r=>r.url().endsWith('/swap')&&r.request().method()==='POST');
 await click('Xác nhận đổi bữa');
 const r=await requested;
 assert(r.ok(),'swap '+r.status()+' '+(await r.text()).slice(0,200));
 const second=await r.json();
 assert(second.plan.meals.some(m=>m.source_meal_ref===String(pair.b)));
 assert.deepEqual(first.plan.meals.map(m=>m.source_meal_ref===String(pair.a)?String(pair.b):m.source_meal_ref),
                  second.plan.meals.map(m=>m.source_meal_ref));
 assert(second.validation_snapshot.passes_v3_day_checks);
 if(anonymous)await page.getByRole('status').filter({hasText:'Đã đổi bữa trong thực đơn.'}).waitFor();
 else await page.getByRole('status').filter({hasText:'Đã đổi bữa và ghi nhớ lựa chọn.'}).waitFor({timeout:90000});
 await page.getByRole('heading',{name:'Thực đơn đề xuất'}).scrollIntoViewIfNeeded();
 await page.screenshot({path:anonymous?'.local/v7-swap-guest.png':'.local/v7-swap.png',fullPage:true});
 await click('Áp dụng thực đơn');
 await page.getByRole('button',{name:'Đã áp dụng',exact:true}).waitFor();
 assert((await call('GET','plans?domain=nutrition')).some(p=>p.plan_id===second.plan.plan_id&&p.status==='applied'));
 console.log('PASS verified swap + apply');
 await page.goto(url+'/ke-hoach');
 await page.getByText(/Đã áp dụng|Đang áp dụng|Đang dùng/i).first().waitFor();
 const savedCard=page.locator('article').filter({has:page.getByRole('heading',{name:new RegExp('Phiên bản '+second.plan.revision+'$')})});
 if(swapTitle)await savedCard.locator('summary').filter({hasText:swapTitle}).waitFor();
 await page.screenshot({path:'.local/v7-applied.png',fullPage:true});
 fs.writeFileSync(anonymous?'.local/v7-swap-no-learning.json':'.local/v7-swap-result.json',JSON.stringify({source:'synthetic_web_v7',account:login.account.account_id,first:first.plan.plan_id,second:second.plan.plan_id,changed:[pair.a,pair.b],applied:true}));
 console.log('PASS page');
 }catch(e){console.log((await page.locator('body').innerText()).slice(0,650));throw e}finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})


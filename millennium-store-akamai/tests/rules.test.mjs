import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare,picture} from '../webview/rules.ts';
const origin='https://store.steampowered.com';
for(const route of ['/','/search/?term=Portal+2&tags=11%2C13','/specials','/category/strategy',
    '/app/620/Portal_2/','/tags/ru/%D0%A0%D0%9F%D0%93/','/genre/Action/','/sale/festival',
    '/bundle/42/Pack','/sub/5','/charts/topselling/US/']) {
    test('catalog '+route.split('/')[1],()=>{
        const path=origin+route;
        assert.equal(prepare(path+'#media'),path+(route.includes('?')?'&':'?')+'_cdn=akamai#media');
        assert.equal(prepare(prepare(route)),prepare(route));
    });
}
test('duplicate keys and query order',()=>{
    assert.equal(prepare('/?snr=1_4&%5Fcdn=abc&cc=ru&_cdn=fastly#top'),'/?snr=1_4&_cdn=akamai&cc=ru#top');
});
for(const [i,path] of ['#item','?x=1','//example.org/','javascript:alert(1)','steam://run/1','http://store.steampowered.com/',
    origin+'.example.org/',origin+'@example.org/','https://steamcommunity.com/','/account/','/checkout/','/cart/','/agecheck/app/1/',
    '/app/1/ajax','/login/','/search/?filter=wishlist','/wishlist','/profiles/123','/sale/redirect','/sub/42/addfreelicense',
    '/search/?token=a','/search/?term=abc%26sessionid%3Dx','/search/?returnUrl=abc','/app/1/%2e%2e','/app/1/x%2fy',
    '/app/1/%252F','/app/1/%0a','/app/1/%FF','/app/1/%','/app/1/../../cart/','/category/checkout','/app/0/','/app/1/#access_token=bad',
    '/search/?term=steam%3A%2F%2Frun%2F2','/app/1/?overlay=1','/api/appdetails','/app/42/\\login'].entries())
    test('deny path '+i,()=>assert.equal(prepare(path),null));

const image='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg';
test('static pair, timestamp and srcset',()=>{
    assert.equal(picture(image+'?t=100',false),image.replace('fastly','akamai')+'?t=100');
    const set=image+' 1x, '+image+' 2x';
    assert.equal(picture(set,true),set.replaceAll('fastly','akamai'));
    assert.equal(picture(set+', data:image/png;base64,x 3x',true),null);
});
for(const [i,raw] of ['?sig=1','?t=3&token=x','#foo','.mp4','.webm','.mpd','.m3u8','.js','/../login'].entries())
    test('deny media '+i,()=>assert.equal(picture(image+raw,false),null));
test('exact media hosts only',()=>{
    for(const path of [image.replace('https','http'),image.replace('.com/','.com.evil/'),
        image.replace('shared','cdn'),image.replace('steam/apps','users'),image.replace('fastly','akamai')])
        assert.equal(picture(path,false),null);
});
import {background} from '../webview/rules.ts';
test('public seasonal sale and gallery samples',()=>{
    const path='/app/2373990/Solo_Leveling_ARISE_OVERDRIVE/?snr=1_4_seasonalsale__646';
    assert.equal(prepare(path),path+'&_cdn=akamai');
    const bg='https://shared.fastly.steamstatic.com/store_item_assets/steam/clusters/seasonalsales/abee02b9e86b7bfe8b48db81/f2ea79d720e1b9d11b888e8a14ba11cc8c367236/page_bg_english.webp?t=1797545956';
    assert.equal(background("url( '"+bg+"' )"),bg.replace('fastly','akamai'));
    for (const bad of ['url('+bg+'),url('+bg+')','url('+bg+'&sig=123)','linear-gradient(red,blue),url('+bg+')','url('+bg.replace('seasonalsales','unknown')+')'])
        assert.equal(background(bad),null);
    const alt=image.replace('fastly','akamai');
    assert.equal(picture(image+' 400w, '+alt+' 800w',true),alt+' 400w, '+alt+' 800w');
});

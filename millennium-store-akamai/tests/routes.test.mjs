import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surface} from '../webview/surfaces.ts';
import {prepare} from '../webview/rules.ts';
import {pageKey,samePage} from '../webview/address.ts';
const store='https://store.steampowered.com',hub='https://steamcommunity.com';
const routes=[
    [store+'/','store'],[store+'/app/10/?l=russian&_cdn=akamai','store'],
    [store+'/news/app/10/view/123','news'],[hub+'/app/10/news/','news'],
    [hub+'/app/10/allnews/','news'],[hub+'/app/10/guides/?browsefilter=toprated&requiredtags%5B%5D=Gameplay','guides'],
    [hub+'/workshop/browse/?appid=10&browsesort=mostrecent&section=readytouseitems&actualsort=mostrecent&p=3','workshop'],
    [hub+'/workshop/browse/?appid=10&searchtext=&childpublishedfileid=0&browsesort=trend&days=7&requiredtags%5B%5D=Mod&excludedtags%5B%5D=Map','workshop'],
    [hub+'/app/10/','community'],[hub+'/app/10/discussions/0/?fp=2','community'],
    [hub+'/workshop/discussions/0/','community'],[hub+'/app/10/reviews/?filterLanguage=english','community'],
    [hub+'/app/10/screenshots/?screenshotspage=3','community'],[hub+'/app/10/images/?artpage=2','community'],
    [store+'/wishlist/','wishlist'],[store+'/wishlist/id/example/','wishlist'],
    [hub+'/id/example/','profile'],[hub+'/profiles/76561198000000000/screenshots/','profile']
];
for(const [i,[url,kind]] of routes.entries())test('numeric scroll equivalence '+kind+' '+i,()=>{
    for(const hash of ['','#scrollTop=0','#scrollTop=1500','#scrollTop=10.25']){
        assert.equal(surface(new URL(url+hash)),kind);
        assert.equal(pageKey(url+hash),url);
        assert.ok(samePage(url+hash,url+'#scrollTop=5'));
    }
});
test('scroll never swallows another fragment or query',()=>{
    const url=store+'/app/10/?l=russian';
    assert.equal(prepare(url+'#scrollTop=0'),url+'&_cdn=akamai#scrollTop=0');
    for(const tail of ['#scrollTop=1#scrollTop=2','#scrollTop=-1','#scrollTop=1e9','#scrollTop=0&token=x',
        '#scrollTop=0?x','#scrollTop=','#scrollTop=%31','#scrollTop=9999999999999','#scrollTop=0/','#token#scrollTop=0',
        '?token=x#scrollTop=0','&signature=123#scrollTop=0']){
        assert.equal(surface(new URL(url+tail)),null,tail);
        assert.equal(samePage(url+tail,url),false);
    }
    for(const extra of ['#media','?p=2','/','#top#scrollTop=1'])assert.equal(samePage(url,url+extra),false);
});
test('no expansion to private operations or secret addresses',()=>{
    for(const path of ['/id/example/edit/','/id/example/inventory/','/profiles/76561198000000000/friends/',
        '/my/','/id/example/?token=x','/id/login/','/tradeoffer/new/','/app/123/discussions/?fp=token',
        '/app/123/tradingforum/','/workshop/browse/?browsefilter=mysubscriptions','/workshop/browse/?appid=1&sig=3',
        '/id/example/?l=token','/app/10/news/?key=1','/market/myhistory/','/id/example/?id=123']){
        assert.equal(surface(new URL(hub+path+'#scrollTop=1')),null,path);
    }
    for(const path of ['/wishlist/?sessionid=x','/wishlist/id/example/edit','/wishlist/?signature=x','/account/',
        '/checkout/','/login/','/cart/','/app/10/?token=x','/wishlist/id/example/?l=x&snr=password']){
        assert.equal(surface(new URL(store+path+'#scrollTop=0')),null,path);
    }
    for(const url of [store+'.example/wishlist/',hub+'@foreign.test/id/example/','http://steamcommunity.com/id/example/'])
        assert.equal(surface(new URL(url)),null);
});

test('wishlist release order stays cover-only and cannot become a prepared link',()=>{
    for(const path of ['/wishlist/','/wishlist/id/Fixture/','/wishlist/profiles/'+'0'.repeat(17)+'/']){
        for(const suffix of ['?sort=releasedate','?l=russian&sort=releasedate&p=2#scrollTop=5']){
            const raw=store+path+suffix;
            const url=new URL(raw);
            assert.equal(surface(url),'wishlist');
            assert.equal(url.href,raw);
            assert.equal(prepare(raw),null);
        }
    }
});
test('wishlist sort rejects duplicates, ambiguous spellings, secrets, other screens and profiles',()=>{
    for(const query of ['sort','sort=','sort=unknown','sort=ReleaseDate','sort=releasedate%20',
        'sort=release%64ate','%73ort=releasedate','sort=releasedate&sort=releasedate',
        'sort=releasedate&%73ort=other','sort=other&sort=releasedate','sort=releasedate&token=hidden',
        'sort=releasedate&extra=1','sort=releasedate#private','sort=releasedate&sort[]=releasedate']){
        assert.equal(surface(new URL(store+'/wishlist/id/Fixture/?'+query)),null,query);
    }
    for(const path of [hub+'/id/Fixture/',hub+'/profiles/'+'0'.repeat(17)+'/',store+'/wishlist/id/Fixture/edit/',
        store+'/wishlist/profiles/123/',store+'/wishlist/id/login/',store+'/account/']){
        assert.equal(surface(new URL(path+'?sort=releasedate')),null);
    }
});

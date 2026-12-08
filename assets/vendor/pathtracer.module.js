// @ts-nocheck
// three-gpu-pathtracer 0.0.24; three-mesh-bvh 0.9.2; esbuild 0.28.2
// Compatibility patches: tools/vendor-pathtracer.mjs
/* three-gpu-pathtracer
MIT License

Copyright (c) 2021 Garrett Johnson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/* three-mesh-bvh
MIT License

Copyright (c) 2018 Garrett Johnson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
/* glslSmartDeNoise (used by DenoiseMaterial)
BSD 2-Clause License

Copyright (c) 2019-2020 Michele Morrone
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

*/
var es=Object.defineProperty;var ts=(o,e)=>{for(var t in e)es(o,t,{get:e[t],enumerable:!0})};import{BufferGeometry as Sa}from"./three.module.js";import{BufferAttribute as Us,Box3 as yo,FrontSide as vo}from"./three.module.js";var _r=Math.pow(2,-24),vt=Symbol("SKIP_GENERATION");import{BufferAttribute as is}from"./three.module.js";function Ri(o){return o.index?o.index.count:o.attributes.position.count}function q(o){return Ri(o)/3}function Pi(o,e=ArrayBuffer){return o>65535?new Uint32Array(new e(4*o)):new Uint16Array(new e(2*o))}function Ar(o,e){if(!o.index){let t=o.attributes.position.count,i=e.useSharedArrayBuffer?SharedArrayBuffer:ArrayBuffer,n=Pi(t,i);o.setIndex(new is(n,1));for(let s=0;s<t;s++)n[s]=s}}function Fi(o,e){let t=q(o),i=e||o.drawRange,n=i.start/3,s=(i.start+i.count)/3,r=Math.max(0,n),c=Math.min(t,s)-r;return[{offset:Math.floor(r),count:Math.floor(c)}]}function Mi(o,e){if(!o.groups||!o.groups.length)return Fi(o,e);let t=[],i=new Set,n=e||o.drawRange,s=n.start/3,r=(n.start+n.count)/3;for(let l of o.groups){let m=l.start/3,f=(l.start+l.count)/3;i.add(Math.max(s,m)),i.add(Math.min(r,f))}let c=Array.from(i.values()).sort((l,m)=>l-m);for(let l=0;l<c.length-1;l++){let m=c[l],f=c[l+1];t.push({offset:Math.floor(m),count:Math.floor(f-m)})}return t}function Ir(o,e){let t=q(o),i=Mi(o,e).sort((r,c)=>r.offset-c.offset),n=i[i.length-1];n.count=Math.min(t-n.offset,n.count);let s=0;return i.forEach(({count:r})=>s+=r),t!==s}function xt(o,e,t,i,n){let s=1/0,r=1/0,c=1/0,l=-1/0,m=-1/0,f=-1/0,u=1/0,a=1/0,h=1/0,g=-1/0,T=-1/0,d=-1/0;for(let y=e*6,v=(e+t)*6;y<v;y+=6){let p=o[y+0],b=o[y+1],x=p-b,w=p+b;x<s&&(s=x),w>l&&(l=w),p<u&&(u=p),p>g&&(g=p);let S=o[y+2],I=o[y+3],A=S-I,R=S+I;A<r&&(r=A),R>m&&(m=R),S<a&&(a=S),S>T&&(T=S);let F=o[y+4],_=o[y+5],P=F-_,M=F+_;P<c&&(c=P),M>f&&(f=M),F<h&&(h=F),F>d&&(d=F)}i[0]=s,i[1]=r,i[2]=c,i[3]=l,i[4]=m,i[5]=f,n[0]=u,n[1]=a,n[2]=h,n[3]=g,n[4]=T,n[5]=d}function Rr(o,e=null,t=null,i=null){let n=o.attributes.position,s=o.index?o.index.array:null,r=q(o),c=n.normalized,l;e===null?l=new Float32Array(r*6):l=e,t=t||0,i=i||r;let m=n.array,f=n.offset||0,u=3;n.isInterleavedBufferAttribute&&(u=n.data.stride);let a=["getX","getY","getZ"];for(let h=t;h<t+i;h++){let g=h*3,T=h*6,d=g+0,y=g+1,v=g+2;s&&(d=s[d],y=s[y],v=s[v]),c||(d=d*u+f,y=y*u+f,v=v*u+f);for(let p=0;p<3;p++){let b,x,w;c?(b=n[a[p]](d),x=n[a[p]](y),w=n[a[p]](v)):(b=m[d+p],x=m[y+p],w=m[v+p]);let S=b;x<S&&(S=x),w<S&&(S=w);let I=b;x>I&&(I=x),w>I&&(I=w);let A=(I-S)/2,R=p*2;l[T+R+0]=S+A,l[T+R+1]=A+(Math.abs(S)+A)*_r}}return l}function E(o,e,t){return t.min.x=e[o],t.min.y=e[o+1],t.min.z=e[o+2],t.max.x=e[o+3],t.max.y=e[o+4],t.max.z=e[o+5],t}function Ci(o){let e=-1,t=-1/0;for(let i=0;i<3;i++){let n=o[i+3]-o[i];n>t&&(t=n,e=i)}return e}function Di(o,e){e.set(o)}function Bi(o,e,t){let i,n;for(let s=0;s<3;s++){let r=s+3;i=o[s],n=e[s],t[s]=i<n?i:n,i=o[r],n=e[r],t[r]=i>n?i:n}}function Xe(o,e,t){for(let i=0;i<3;i++){let n=e[o+2*i],s=e[o+2*i+1],r=n-s,c=n+s;r<t[i]&&(t[i]=r),c>t[i+3]&&(t[i+3]=c)}}function Pe(o){let e=o[3]-o[0],t=o[4]-o[1],i=o[5]-o[2];return 2*(e*t+t*i+i*e)}var oe=32,os=(o,e)=>o.candidate-e.candidate,se=new Array(oe).fill().map(()=>({count:0,bounds:new Float32Array(6),rightCacheBounds:new Float32Array(6),leftCacheBounds:new Float32Array(6),candidate:0})),yt=new Float32Array(6);function Cr(o,e,t,i,n,s){let r=-1,c=0;if(s===0)r=Ci(e),r!==-1&&(c=(e[r]+e[r+3])/2);else if(s===1)r=Ci(o),r!==-1&&(c=ns(t,i,n,r));else if(s===2){let l=Pe(o),m=1.25*n,f=i*6,u=(i+n)*6;for(let a=0;a<3;a++){let h=e[a],d=(e[a+3]-h)/oe;if(n<oe/4){let y=[...se];y.length=n;let v=0;for(let b=f;b<u;b+=6,v++){let x=y[v];x.candidate=t[b+2*a],x.count=0;let{bounds:w,leftCacheBounds:S,rightCacheBounds:I}=x;for(let A=0;A<3;A++)I[A]=1/0,I[A+3]=-1/0,S[A]=1/0,S[A+3]=-1/0,w[A]=1/0,w[A+3]=-1/0;Xe(b,t,w)}y.sort(os);let p=n;for(let b=0;b<p;b++){let x=y[b];for(;b+1<p&&y[b+1].candidate===x.candidate;)y.splice(b+1,1),p--}for(let b=f;b<u;b+=6){let x=t[b+2*a];for(let w=0;w<p;w++){let S=y[w];x>=S.candidate?Xe(b,t,S.rightCacheBounds):(Xe(b,t,S.leftCacheBounds),S.count++)}}for(let b=0;b<p;b++){let x=y[b],w=x.count,S=n-x.count,I=x.leftCacheBounds,A=x.rightCacheBounds,R=0;w!==0&&(R=Pe(I)/l);let F=0;S!==0&&(F=Pe(A)/l);let _=1+1.25*(R*w+F*S);_<m&&(r=a,m=_,c=x.candidate)}}else{for(let p=0;p<oe;p++){let b=se[p];b.count=0,b.candidate=h+d+p*d;let x=b.bounds;for(let w=0;w<3;w++)x[w]=1/0,x[w+3]=-1/0}for(let p=f;p<u;p+=6){let w=~~((t[p+2*a]-h)/d);w>=oe&&(w=oe-1);let S=se[w];S.count++,Xe(p,t,S.bounds)}let y=se[oe-1];Di(y.bounds,y.rightCacheBounds);for(let p=oe-2;p>=0;p--){let b=se[p],x=se[p+1];Bi(b.bounds,x.rightCacheBounds,b.rightCacheBounds)}let v=0;for(let p=0;p<oe-1;p++){let b=se[p],x=b.count,w=b.bounds,I=se[p+1].rightCacheBounds;x!==0&&(v===0?Di(w,yt):Bi(w,yt,yt)),v+=x;let A=0,R=0;v!==0&&(A=Pe(yt)/l);let F=n-v;F!==0&&(R=Pe(I)/l);let _=1+1.25*(A*v+R*F);_<m&&(r=a,m=_,c=b.candidate)}}}}else console.warn(`MeshBVH: Invalid build strategy value ${s} used.`);return{axis:r,pos:c}}function ns(o,e,t,i){let n=0;for(let s=e,r=e+t;s<r;s++)n+=o[s*6+i*2];return n/t}var Fe=class{constructor(){this.boundingData=new Float32Array(6)}};function Dr(o,e,t,i,n,s){let r=i,c=i+n-1,l=s.pos,m=s.axis*2;for(;;){for(;r<=c&&t[r*6+m]<l;)r++;for(;r<=c&&t[c*6+m]>=l;)c--;if(r<c){for(let f=0;f<3;f++){let u=e[r*3+f];e[r*3+f]=e[c*3+f],e[c*3+f]=u}for(let f=0;f<6;f++){let u=t[r*6+f];t[r*6+f]=t[c*6+f],t[c*6+f]=u}r++,c--}else return r}}function Br(o,e,t,i,n,s){let r=i,c=i+n-1,l=s.pos,m=s.axis*2;for(;;){for(;r<=c&&t[r*6+m]<l;)r++;for(;r<=c&&t[c*6+m]>=l;)c--;if(r<c){let f=o[r];o[r]=o[c],o[c]=f;for(let u=0;u<6;u++){let a=t[r*6+u];t[r*6+u]=t[c*6+u],t[c*6+u]=a}r++,c--}else return r}}function N(o,e){return e[o+15]===65535}function z(o,e){return e[o+6]}function O(o,e){return e[o+14]}function U(o){return o+8}function H(o,e){return e[o+6]}function Me(o,e){return e[o+7]}var Er,Qe,bt,Lr,ss=Math.pow(2,32);function Tt(o){return"count"in o?1:1+Tt(o.left)+Tt(o.right)}function Nr(o,e,t){return Er=new Float32Array(t),Qe=new Uint32Array(t),bt=new Uint16Array(t),Lr=new Uint8Array(t),Ei(o,e)}function Ei(o,e){let t=o/4,i=o/2,n="count"in e,s=e.boundingData;for(let r=0;r<6;r++)Er[t+r]=s[r];if(n)if(e.buffer){let r=e.buffer;Lr.set(new Uint8Array(r),o);for(let c=o,l=o+r.byteLength;c<l;c+=32){let m=c/2;N(m,bt)||(Qe[c/4+6]+=t)}return o+r.byteLength}else{let r=e.offset,c=e.count;return Qe[t+6]=r,bt[i+14]=c,bt[i+15]=65535,o+32}else{let r=e.left,c=e.right,l=e.splitAxis,m;if(m=Ei(o+32,r),m/4>ss)throw new Error("MeshBVH: Cannot store child pointer greater than 32 bits.");return Qe[t+6]=m/4,m=Ei(m,c),Qe[t+7]=l,m}}function as(o,e){let t=(o.index?o.index.count:o.attributes.position.count)/3,i=t>2**16,n=i?4:2,s=e?new SharedArrayBuffer(t*n):new ArrayBuffer(t*n),r=i?new Uint32Array(s):new Uint16Array(s);for(let c=0,l=r.length;c<l;c++)r[c]=c;return r}function cs(o,e,t,i,n){let{maxDepth:s,verbose:r,maxLeafTris:c,strategy:l,onProgress:m,indirect:f}=n,u=o._indirectBuffer,a=o.geometry,h=a.index?a.index.array:null,g=f?Br:Dr,T=q(a),d=new Float32Array(6),y=!1,v=new Fe;return xt(e,t,i,v.boundingData,d),b(v,t,i,d),v;function p(x){m&&m(x/T)}function b(x,w,S,I=null,A=0){if(!y&&A>=s&&(y=!0,r&&(console.warn(`MeshBVH: Max depth of ${s} reached when generating BVH. Consider increasing maxDepth.`),console.warn(a))),S<=c||A>=s)return p(w+S),x.offset=w,x.count=S,x;let R=Cr(x.boundingData,I,e,w,S,l);if(R.axis===-1)return p(w+S),x.offset=w,x.count=S,x;let F=g(u,h,e,w,S,R);if(F===w||F===w+S)p(w+S),x.offset=w,x.count=S;else{x.splitAxis=R.axis;let _=new Fe,P=w,M=F-w;x.left=_,xt(e,P,M,_.boundingData,d),b(_,P,M,d,A+1);let C=new Fe,B=F,W=S-M;x.right=C,xt(e,B,W,C.boundingData,d),b(C,B,W,d,A+1)}return x}}function zr(o,e){let t=o.geometry;e.indirect&&(o._indirectBuffer=as(t,e.useSharedArrayBuffer),Ir(t,e.range)&&!e.verbose&&console.warn('MeshBVH: Provided geometry contains groups or a range that do not fully span the vertex contents while using the "indirect" option. BVH may incorrectly report intersections on unrendered portions of the geometry.')),o._indirectBuffer||Ar(t,e);let i=e.useSharedArrayBuffer?SharedArrayBuffer:ArrayBuffer,n=Fi(t,e.range),s=Rr(t,null,n[0].offset,n[0].count),r=e.indirect?n:Mi(t,e.range);o._roots=r.map(c=>{let l=cs(o,s,c.offset,c.count,e),m=Tt(l),f=new i(32*m);return Nr(0,l,f),f})}import{Vector3 as ce,Matrix4 as Ur,Line3 as Vr}from"./three.module.js";import{Vector3 as ls}from"./three.module.js";var $=class{constructor(){this.min=1/0,this.max=-1/0}setFromPointsField(e,t){let i=1/0,n=-1/0;for(let s=0,r=e.length;s<r;s++){let l=e[s][t];i=l<i?l:i,n=l>n?l:n}this.min=i,this.max=n}setFromPoints(e,t){let i=1/0,n=-1/0;for(let s=0,r=t.length;s<r;s++){let c=t[s],l=e.dot(c);i=l<i?l:i,n=l>n?l:n}this.min=i,this.max=n}isSeparated(e){return this.min>e.max||e.min>this.max}};$.prototype.setFromBox=(function(){let o=new ls;return function(t,i){let n=i.min,s=i.max,r=1/0,c=-1/0;for(let l=0;l<=1;l++)for(let m=0;m<=1;m++)for(let f=0;f<=1;f++){o.x=n.x*l+s.x*(1-l),o.y=n.y*m+s.y*(1-m),o.z=n.z*f+s.z*(1-f);let u=t.dot(o);r=Math.min(u,r),c=Math.max(u,c)}this.min=r,this.max=c}})();var kl=(function(){let o=new $;return function(t,i){let n=t.points,s=t.satAxes,r=t.satBounds,c=i.points,l=i.satAxes,m=i.satBounds;for(let f=0;f<3;f++){let u=r[f],a=s[f];if(o.setFromPoints(a,c),u.isSeparated(o))return!1}for(let f=0;f<3;f++){let u=m[f],a=l[f];if(o.setFromPoints(a,n),u.isSeparated(o))return!1}}})();import{Triangle as hs,Vector3 as J,Vector2 as kr,Line3 as Ce,Plane as ps}from"./three.module.js";import{Vector3 as pe,Vector2 as us,Plane as fs,Line3 as ms}from"./three.module.js";var ds=(function(){let o=new pe,e=new pe,t=new pe;return function(n,s,r){let c=n.start,l=o,m=s.start,f=e;t.subVectors(c,m),o.subVectors(n.end,n.start),e.subVectors(s.end,s.start);let u=t.dot(f),a=f.dot(l),h=f.dot(f),g=t.dot(l),d=l.dot(l)*h-a*a,y,v;d!==0?y=(u*a-g*h)/d:y=0,v=(u+y*a)/h,r.x=y,r.y=v}})(),Ke=(function(){let o=new us,e=new pe,t=new pe;return function(n,s,r,c){ds(n,s,o);let l=o.x,m=o.y;if(l>=0&&l<=1&&m>=0&&m<=1){n.at(l,r),s.at(m,c);return}else if(l>=0&&l<=1){m<0?s.at(0,c):s.at(1,c),n.closestPointToPoint(c,!0,r);return}else if(m>=0&&m<=1){l<0?n.at(0,r):n.at(1,r),s.closestPointToPoint(r,!0,c);return}else{let f;l<0?f=n.start:f=n.end;let u;m<0?u=s.start:u=s.end;let a=e,h=t;if(n.closestPointToPoint(u,!0,e),s.closestPointToPoint(f,!0,t),a.distanceToSquared(u)<=h.distanceToSquared(f)){r.copy(a),c.copy(u);return}else{r.copy(f),c.copy(h);return}}}})(),Or=(function(){let o=new pe,e=new pe,t=new fs,i=new ms;return function(s,r){let{radius:c,center:l}=s,{a:m,b:f,c:u}=r;if(i.start=m,i.end=f,i.closestPointToPoint(l,!0,o).distanceTo(l)<=c||(i.start=m,i.end=u,i.closestPointToPoint(l,!0,o).distanceTo(l)<=c)||(i.start=f,i.end=u,i.closestPointToPoint(l,!0,o).distanceTo(l)<=c))return!0;let T=r.getPlane(t);if(Math.abs(T.distanceToPoint(l))<=c){let y=T.projectPoint(l,e);if(r.containsPoint(y))return!0}return!1}})();var gs=["x","y","z"],ne=1e-15,Hr=ne*ne;function Q(o){return Math.abs(o)<ne}var V=class extends hs{constructor(...e){super(...e),this.isExtendedTriangle=!0,this.satAxes=new Array(4).fill().map(()=>new J),this.satBounds=new Array(4).fill().map(()=>new $),this.points=[this.a,this.b,this.c],this.plane=new ps,this.isDegenerateIntoSegment=!1,this.isDegenerateIntoPoint=!1,this.degenerateSegment=new Ce,this.needsUpdate=!0}intersectsSphere(e){return Or(e,this)}update(){let e=this.a,t=this.b,i=this.c,n=this.points,s=this.satAxes,r=this.satBounds,c=s[0],l=r[0];this.getNormal(c),l.setFromPoints(c,n);let m=s[1],f=r[1];m.subVectors(e,t),f.setFromPoints(m,n);let u=s[2],a=r[2];u.subVectors(t,i),a.setFromPoints(u,n);let h=s[3],g=r[3];h.subVectors(i,e),g.setFromPoints(h,n);let T=m.length(),d=u.length(),y=h.length();this.isDegenerateIntoPoint=!1,this.isDegenerateIntoSegment=!1,T<ne?d<ne||y<ne?this.isDegenerateIntoPoint=!0:(this.isDegenerateIntoSegment=!0,this.degenerateSegment.start.copy(e),this.degenerateSegment.end.copy(i)):d<ne?y<ne?this.isDegenerateIntoPoint=!0:(this.isDegenerateIntoSegment=!0,this.degenerateSegment.start.copy(t),this.degenerateSegment.end.copy(e)):y<ne&&(this.isDegenerateIntoSegment=!0,this.degenerateSegment.start.copy(i),this.degenerateSegment.end.copy(t)),this.plane.setFromNormalAndCoplanarPoint(c,e),this.needsUpdate=!1}};V.prototype.closestPointToSegment=(function(){let o=new J,e=new J,t=new Ce;return function(n,s=null,r=null){let{start:c,end:l}=n,m=this.points,f,u=1/0;for(let a=0;a<3;a++){let h=(a+1)%3;t.start.copy(m[a]),t.end.copy(m[h]),Ke(t,n,o,e),f=o.distanceToSquared(e),f<u&&(u=f,s&&s.copy(o),r&&r.copy(e))}return this.closestPointToPoint(c,o),f=c.distanceToSquared(o),f<u&&(u=f,s&&s.copy(o),r&&r.copy(c)),this.closestPointToPoint(l,o),f=l.distanceToSquared(o),f<u&&(u=f,s&&s.copy(o),r&&r.copy(l)),Math.sqrt(u)}})();V.prototype.intersectsTriangle=(function(){let o=new V,e=new $,t=new $,i=new J,n=new J,s=new J,r=new J,c=new Ce,l=new Ce,m=new J,f=new kr,u=new kr;function a(p,b,x,w){let S=i;!p.isDegenerateIntoPoint&&!p.isDegenerateIntoSegment?S.copy(p.plane.normal):S.copy(b.plane.normal);let I=p.satBounds,A=p.satAxes;for(let _=1;_<4;_++){let P=I[_],M=A[_];if(e.setFromPoints(M,b.points),P.isSeparated(e)||(r.copy(S).cross(M),e.setFromPoints(r,p.points),t.setFromPoints(r,b.points),e.isSeparated(t)))return!1}let R=b.satBounds,F=b.satAxes;for(let _=1;_<4;_++){let P=R[_],M=F[_];if(e.setFromPoints(M,p.points),P.isSeparated(e)||(r.crossVectors(S,M),e.setFromPoints(r,p.points),t.setFromPoints(r,b.points),e.isSeparated(t)))return!1}return x&&(w||console.warn("ExtendedTriangle.intersectsTriangle: Triangles are coplanar which does not support an output edge. Setting edge to 0, 0, 0."),x.start.set(0,0,0),x.end.set(0,0,0)),!0}function h(p,b,x,w,S,I,A,R,F,_,P){let M=A/(A-R);_.x=w+(S-w)*M,P.start.subVectors(b,p).multiplyScalar(M).add(p),M=A/(A-F),_.y=w+(I-w)*M,P.end.subVectors(x,p).multiplyScalar(M).add(p)}function g(p,b,x,w,S,I,A,R,F,_,P){if(S>0)h(p.c,p.a,p.b,w,b,x,F,A,R,_,P);else if(I>0)h(p.b,p.a,p.c,x,b,w,R,A,F,_,P);else if(R*F>0||A!=0)h(p.a,p.b,p.c,b,x,w,A,R,F,_,P);else if(R!=0)h(p.b,p.a,p.c,x,b,w,R,A,F,_,P);else if(F!=0)h(p.c,p.a,p.b,w,b,x,F,A,R,_,P);else return!0;return!1}function T(p,b,x,w){let S=b.degenerateSegment,I=p.plane.distanceToPoint(S.start),A=p.plane.distanceToPoint(S.end);return Q(I)?Q(A)?a(p,b,x,w):(x&&(x.start.copy(S.start),x.end.copy(S.start)),p.containsPoint(S.start)):Q(A)?(x&&(x.start.copy(S.end),x.end.copy(S.end)),p.containsPoint(S.end)):p.plane.intersectLine(S,i)!=null?(x&&(x.start.copy(i),x.end.copy(i)),p.containsPoint(i)):!1}function d(p,b,x){let w=b.a;return Q(p.plane.distanceToPoint(w))&&p.containsPoint(w)?(x&&(x.start.copy(w),x.end.copy(w)),!0):!1}function y(p,b,x){let w=p.degenerateSegment,S=b.a;return w.closestPointToPoint(S,!0,i),S.distanceToSquared(i)<Hr?(x&&(x.start.copy(S),x.end.copy(S)),!0):!1}function v(p,b,x,w){if(p.isDegenerateIntoSegment)if(b.isDegenerateIntoSegment){let S=p.degenerateSegment,I=b.degenerateSegment,A=n,R=s;S.delta(A),I.delta(R);let F=i.subVectors(I.start,S.start),_=A.x*R.y-A.y*R.x;if(Q(_))return!1;let P=(F.x*R.y-F.y*R.x)/_,M=-(A.x*F.y-A.y*F.x)/_;if(P<0||P>1||M<0||M>1)return!1;let C=S.start.z+A.z*P,B=I.start.z+R.z*M;return Q(C-B)?(x&&(x.start.copy(S.start).addScaledVector(A,P),x.end.copy(S.start).addScaledVector(A,P)),!0):!1}else return b.isDegenerateIntoPoint?y(p,b,x):T(b,p,x,w);else{if(p.isDegenerateIntoPoint)return b.isDegenerateIntoPoint?b.a.distanceToSquared(p.a)<Hr?(x&&(x.start.copy(p.a),x.end.copy(p.a)),!0):!1:b.isDegenerateIntoSegment?y(b,p,x):d(b,p,x);if(b.isDegenerateIntoPoint)return d(p,b,x);if(b.isDegenerateIntoSegment)return T(p,b,x,w)}}return function(b,x=null,w=!1){this.needsUpdate&&this.update(),b.isExtendedTriangle?b.needsUpdate&&b.update():(o.copy(b),o.update(),b=o);let S=v(this,b,x,w);if(S!==void 0)return S;let I=this.plane,A=b.plane,R=A.distanceToPoint(this.a),F=A.distanceToPoint(this.b),_=A.distanceToPoint(this.c);Q(R)&&(R=0),Q(F)&&(F=0),Q(_)&&(_=0);let P=R*F,M=R*_;if(P>0&&M>0)return!1;let C=I.distanceToPoint(b.a),B=I.distanceToPoint(b.b),W=I.distanceToPoint(b.c);Q(C)&&(C=0),Q(B)&&(B=0),Q(W)&&(W=0);let X=C*B,Z=C*W;if(X>0&&Z>0)return!1;n.copy(I.normal),s.copy(A.normal);let Ie=n.cross(s),he=0,Ai=Math.abs(Ie.x),Sr=Math.abs(Ie.y);Sr>Ai&&(Ai=Sr,he=1),Math.abs(Ie.z)>Ai&&(he=2);let Re=gs[he],jn=this.a[Re],Xn=this.b[Re],Qn=this.c[Re],Kn=b.a[Re],Zn=b.b[Re],Jn=b.c[Re];if(g(this,jn,Xn,Qn,P,M,R,F,_,f,c))return a(this,b,x,w);if(g(b,Kn,Zn,Jn,X,Z,C,B,W,u,l))return a(this,b,x,w);if(f.y<f.x){let Ii=f.y;f.y=f.x,f.x=Ii,m.copy(c.start),c.start.copy(c.end),c.end.copy(m)}if(u.y<u.x){let Ii=u.y;u.y=u.x,u.x=Ii,m.copy(l.start),l.start.copy(l.end),l.end.copy(m)}return f.y<u.x||u.y<f.x?!1:(x&&(u.x>f.x?x.start.copy(l.start):x.start.copy(c.start),u.y<f.y?x.end.copy(l.end):x.end.copy(c.end)),!0)}})();V.prototype.distanceToPoint=(function(){let o=new J;return function(t){return this.closestPointToPoint(t,o),t.distanceTo(o)}})();V.prototype.distanceToTriangle=(function(){let o=new J,e=new J,t=["a","b","c"],i=new Ce,n=new Ce;return function(r,c=null,l=null){let m=c||l?i:null;if(this.intersectsTriangle(r,m))return(c||l)&&(c&&m.getCenter(c),l&&m.getCenter(l)),0;let f=1/0;for(let u=0;u<3;u++){let a,h=t[u],g=r[h];this.closestPointToPoint(g,o),a=g.distanceToSquared(o),a<f&&(f=a,c&&c.copy(o),l&&l.copy(g));let T=this[h];r.closestPointToPoint(T,o),a=T.distanceToSquared(o),a<f&&(f=a,c&&c.copy(T),l&&l.copy(o))}for(let u=0;u<3;u++){let a=t[u],h=t[(u+1)%3];i.set(this[a],this[h]);for(let g=0;g<3;g++){let T=t[g],d=t[(g+1)%3];n.set(r[T],r[d]),Ke(i,n,o,e);let y=o.distanceToSquared(e);y<f&&(f=y,c&&c.copy(o),l&&l.copy(e))}}return Math.sqrt(f)}})();var k=class{constructor(e,t,i){this.isOrientedBox=!0,this.min=new ce,this.max=new ce,this.matrix=new Ur,this.invMatrix=new Ur,this.points=new Array(8).fill().map(()=>new ce),this.satAxes=new Array(3).fill().map(()=>new ce),this.satBounds=new Array(3).fill().map(()=>new $),this.alignedSatBounds=new Array(3).fill().map(()=>new $),this.needsUpdate=!1,e&&this.min.copy(e),t&&this.max.copy(t),i&&this.matrix.copy(i)}set(e,t,i){this.min.copy(e),this.max.copy(t),this.matrix.copy(i),this.needsUpdate=!0}copy(e){this.min.copy(e.min),this.max.copy(e.max),this.matrix.copy(e.matrix),this.needsUpdate=!0}};k.prototype.update=(function(){return function(){let e=this.matrix,t=this.min,i=this.max,n=this.points;for(let m=0;m<=1;m++)for(let f=0;f<=1;f++)for(let u=0;u<=1;u++){let a=1*m|2*f|4*u,h=n[a];h.x=m?i.x:t.x,h.y=f?i.y:t.y,h.z=u?i.z:t.z,h.applyMatrix4(e)}let s=this.satBounds,r=this.satAxes,c=n[0];for(let m=0;m<3;m++){let f=r[m],u=s[m],a=1<<m,h=n[a];f.subVectors(c,h),u.setFromPoints(f,n)}let l=this.alignedSatBounds;l[0].setFromPointsField(n,"x"),l[1].setFromPointsField(n,"y"),l[2].setFromPointsField(n,"z"),this.invMatrix.copy(this.matrix).invert(),this.needsUpdate=!1}})();k.prototype.intersectsBox=(function(){let o=new $;return function(t){this.needsUpdate&&this.update();let i=t.min,n=t.max,s=this.satBounds,r=this.satAxes,c=this.alignedSatBounds;if(o.min=i.x,o.max=n.x,c[0].isSeparated(o)||(o.min=i.y,o.max=n.y,c[1].isSeparated(o))||(o.min=i.z,o.max=n.z,c[2].isSeparated(o)))return!1;for(let l=0;l<3;l++){let m=r[l],f=s[l];if(o.setFromBox(m,t),f.isSeparated(o))return!1}return!0}})();k.prototype.intersectsTriangle=(function(){let o=new V,e=new Array(3),t=new $,i=new $,n=new ce;return function(r){this.needsUpdate&&this.update(),r.isExtendedTriangle?r.needsUpdate&&r.update():(o.copy(r),o.update(),r=o);let c=this.satBounds,l=this.satAxes;e[0]=r.a,e[1]=r.b,e[2]=r.c;for(let a=0;a<3;a++){let h=c[a],g=l[a];if(t.setFromPoints(g,e),h.isSeparated(t))return!1}let m=r.satBounds,f=r.satAxes,u=this.points;for(let a=0;a<3;a++){let h=m[a],g=f[a];if(t.setFromPoints(g,u),h.isSeparated(t))return!1}for(let a=0;a<3;a++){let h=l[a];for(let g=0;g<4;g++){let T=f[g];if(n.crossVectors(h,T),t.setFromPoints(n,e),i.setFromPoints(n,u),t.isSeparated(i))return!1}}return!0}})();k.prototype.closestPointToPoint=(function(){return function(e,t){return this.needsUpdate&&this.update(),t.copy(e).applyMatrix4(this.invMatrix).clamp(this.min,this.max).applyMatrix4(this.matrix),t}})();k.prototype.distanceToPoint=(function(){let o=new ce;return function(t){return this.closestPointToPoint(t,o),t.distanceTo(o)}})();k.prototype.distanceToBox=(function(){let o=["x","y","z"],e=new Array(12).fill().map(()=>new Vr),t=new Array(12).fill().map(()=>new Vr),i=new ce,n=new ce;return function(r,c=0,l=null,m=null){if(this.needsUpdate&&this.update(),this.intersectsBox(r))return(l||m)&&(r.getCenter(n),this.closestPointToPoint(n,i),r.closestPointToPoint(i,n),l&&l.copy(i),m&&m.copy(n)),0;let f=c*c,u=r.min,a=r.max,h=this.points,g=1/0;for(let d=0;d<8;d++){let y=h[d];n.copy(y).clamp(u,a);let v=y.distanceToSquared(n);if(v<g&&(g=v,l&&l.copy(y),m&&m.copy(n),v<f))return Math.sqrt(v)}let T=0;for(let d=0;d<3;d++)for(let y=0;y<=1;y++)for(let v=0;v<=1;v++){let p=(d+1)%3,b=(d+2)%3,x=y<<p|v<<b,w=1<<d|y<<p|v<<b,S=h[x],I=h[w];e[T].set(S,I);let R=o[d],F=o[p],_=o[b],P=t[T],M=P.start,C=P.end;M[R]=u[R],M[F]=y?u[F]:a[F],M[_]=v?u[_]:a[F],C[R]=a[R],C[F]=y?u[F]:a[F],C[_]=v?u[_]:a[F],T++}for(let d=0;d<=1;d++)for(let y=0;y<=1;y++)for(let v=0;v<=1;v++){n.x=d?a.x:u.x,n.y=y?a.y:u.y,n.z=v?a.z:u.z,this.closestPointToPoint(n,i);let p=n.distanceToSquared(i);if(p<g&&(g=p,l&&l.copy(i),m&&m.copy(n),p<f))return Math.sqrt(p)}for(let d=0;d<12;d++){let y=e[d];for(let v=0;v<12;v++){let p=t[v];Ke(y,p,i,n);let b=i.distanceToSquared(n);if(b<g&&(g=b,l&&l.copy(i),m&&m.copy(n),b<f))return Math.sqrt(b)}}return Math.sqrt(g)}})();var le=class{constructor(e){this._getNewPrimitive=e,this._primitives=[]}getPrimitive(){let e=this._primitives;return e.length===0?this._getNewPrimitive():e.pop()}releasePrimitive(e){this._primitives.push(e)}};var Li=class extends le{constructor(){super(()=>new V)}},G=new Li;import{Box3 as xs}from"./three.module.js";var Ni=class{constructor(){this.float32Array=null,this.uint16Array=null,this.uint32Array=null;let e=[],t=null;this.setBuffer=i=>{t&&e.push(t),t=i,this.float32Array=new Float32Array(i),this.uint16Array=new Uint16Array(i),this.uint32Array=new Uint32Array(i)},this.clearBuffer=()=>{t=null,this.float32Array=null,this.uint16Array=null,this.uint32Array=null,e.length!==0&&this.setBuffer(e.pop())}}},D=new Ni;var ue,Be,De=[],St=new le(()=>new xs);function Wr(o,e,t,i,n,s){ue=St.getPrimitive(),Be=St.getPrimitive(),De.push(ue,Be),D.setBuffer(o._roots[e]);let r=zi(0,o.geometry,t,i,n,s);D.clearBuffer(),St.releasePrimitive(ue),St.releasePrimitive(Be),De.pop(),De.pop();let c=De.length;return c>0&&(Be=De[c-1],ue=De[c-2]),r}function zi(o,e,t,i,n=null,s=0,r=0){let{float32Array:c,uint16Array:l,uint32Array:m}=D,f=o*2;if(N(f,l)){let a=z(o,m),h=O(f,l);return E(o,c,ue),i(a,h,!1,r,s+o,ue)}else{let R=function(_){let{uint16Array:P,uint32Array:M}=D,C=_*2;for(;!N(C,P);)_=U(_),C=_*2;return z(_,M)},F=function(_){let{uint16Array:P,uint32Array:M}=D,C=_*2;for(;!N(C,P);)_=H(_,M),C=_*2;return z(_,M)+O(C,P)},a=U(o),h=H(o,m),g=a,T=h,d,y,v,p;if(n&&(v=ue,p=Be,E(g,c,v),E(T,c,p),d=n(v),y=n(p),y<d)){g=h,T=a;let _=d;d=y,y=_,v=p}v||(v=ue,E(g,c,v));let b=N(g*2,l),x=t(v,b,d,r+1,s+g),w;if(x===2){let _=R(g),M=F(g)-_;w=i(_,M,!0,r+1,s+g,v)}else w=x&&zi(g,e,t,i,n,s,r+1);if(w)return!0;p=Be,E(T,c,p);let S=N(T*2,l),I=t(p,S,y,r+1,s+T),A;if(I===2){let _=R(T),M=F(T)-_;A=i(_,M,!0,r+1,s+T,p)}else A=I&&zi(T,e,t,i,n,s,r+1);return!!A}}import{Vector3 as Gr}from"./three.module.js";var Ze=new Gr,Oi=new Gr;function qr(o,e,t={},i=0,n=1/0){let s=i*i,r=n*n,c=1/0,l=null;if(o.shapecast({boundsTraverseOrder:f=>(Ze.copy(e).clamp(f.min,f.max),Ze.distanceToSquared(e)),intersectsBounds:(f,u,a)=>a<c&&a<r,intersectsTriangle:(f,u)=>{f.closestPointToPoint(e,Ze);let a=e.distanceToSquared(Ze);return a<c&&(Oi.copy(Ze),c=a,l=u),a<s}}),c===1/0)return null;let m=Math.sqrt(c);return t.point?t.point.copy(Oi):t.point=Oi.clone(),t.distance=m,t.faceIndex=l,t}import{Vector3 as ie,Vector2 as tt,Triangle as Je,DoubleSide as ys,BackSide as bs,REVISION as Xr}from"./three.module.js";var At=parseInt(Xr)>=169,Ts=parseInt(Xr)<=161,ge=new ie,ve=new ie,xe=new ie,It=new tt,Rt=new tt,Pt=new tt,$r=new ie,Yr=new ie,jr=new ie,et=new ie;function ws(o,e,t,i,n,s,r,c){let l;if(s===bs?l=o.intersectTriangle(i,t,e,!0,n):l=o.intersectTriangle(e,t,i,s!==ys,n),l===null)return null;let m=o.origin.distanceTo(n);return m<r||m>c?null:{distance:m,point:n.clone()}}function Ss(o,e,t,i,n,s,r,c,l,m,f){ge.fromBufferAttribute(e,s),ve.fromBufferAttribute(e,r),xe.fromBufferAttribute(e,c);let u=ws(o,ge,ve,xe,et,l,m,f);if(u){if(i){It.fromBufferAttribute(i,s),Rt.fromBufferAttribute(i,r),Pt.fromBufferAttribute(i,c),u.uv=new tt;let h=Je.getInterpolation(et,ge,ve,xe,It,Rt,Pt,u.uv);At||(u.uv=h)}if(n){It.fromBufferAttribute(n,s),Rt.fromBufferAttribute(n,r),Pt.fromBufferAttribute(n,c),u.uv1=new tt;let h=Je.getInterpolation(et,ge,ve,xe,It,Rt,Pt,u.uv1);At||(u.uv1=h),Ts&&(u.uv2=u.uv1)}if(t){$r.fromBufferAttribute(t,s),Yr.fromBufferAttribute(t,r),jr.fromBufferAttribute(t,c),u.normal=new ie;let h=Je.getInterpolation(et,ge,ve,xe,$r,Yr,jr,u.normal);u.normal.dot(o.direction)>0&&u.normal.multiplyScalar(-1),At||(u.normal=h)}let a={a:s,b:r,c,normal:new ie,materialIndex:0};if(Je.getNormal(ge,ve,xe,a.normal),u.face=a,u.faceIndex=s,At){let h=new ie;Je.getBarycoord(et,ge,ve,xe,h),u.barycoord=h}}return u}function Ee(o,e,t,i,n,s,r){let c=i*3,l=c+0,m=c+1,f=c+2,u=o.index;o.index&&(l=u.getX(l),m=u.getX(m),f=u.getX(f));let{position:a,normal:h,uv:g,uv1:T}=o.attributes,d=Ss(t,a,h,g,T,l,m,f,e,s,r);return d?(d.faceIndex=i,n&&n.push(d),d):null}import{Vector2 as hu,Vector3 as pu,Triangle as gu}from"./three.module.js";function L(o,e,t,i){let n=o.a,s=o.b,r=o.c,c=e,l=e+1,m=e+2;t&&(c=t.getX(c),l=t.getX(l),m=t.getX(m)),n.x=i.getX(c),n.y=i.getY(c),n.z=i.getZ(c),s.x=i.getX(l),s.y=i.getY(l),s.z=i.getZ(l),r.x=i.getX(m),r.y=i.getY(m),r.z=i.getZ(m)}function Qr(o,e,t,i,n,s,r,c){let{geometry:l,_indirectBuffer:m}=o;for(let f=i,u=i+n;f<u;f++)Ee(l,e,t,f,s,r,c)}function Kr(o,e,t,i,n,s,r){let{geometry:c,_indirectBuffer:l}=o,m=1/0,f=null;for(let u=i,a=i+n;u<a;u++){let h;h=Ee(c,e,t,u,null,s,r),h&&h.distance<m&&(f=h,m=h.distance)}return f}function Zr(o,e,t,i,n,s,r){let{geometry:c}=t,{index:l}=c,m=c.attributes.position;for(let f=o,u=e+o;f<u;f++){let a;if(a=f,L(r,a*3,l,m),r.needsUpdate=!0,i(r,a,n,s))return!0}return!1}function Jr(o,e=null){e&&Array.isArray(e)&&(e=new Set(e));let t=o.geometry,i=t.index?t.index.array:null,n=t.attributes.position,s,r,c,l,m=0,f=o._roots;for(let a=0,h=f.length;a<h;a++)s=f[a],r=new Uint32Array(s),c=new Uint16Array(s),l=new Float32Array(s),u(0,m),m+=s.byteLength;function u(a,h,g=!1){let T=a*2;if(c[T+15]===65535){let y=r[a+6],v=c[T+14],p=1/0,b=1/0,x=1/0,w=-1/0,S=-1/0,I=-1/0;for(let A=3*y,R=3*(y+v);A<R;A++){let F=i[A],_=n.getX(F),P=n.getY(F),M=n.getZ(F);_<p&&(p=_),_>w&&(w=_),P<b&&(b=P),P>S&&(S=P),M<x&&(x=M),M>I&&(I=M)}return l[a+0]!==p||l[a+1]!==b||l[a+2]!==x||l[a+3]!==w||l[a+4]!==S||l[a+5]!==I?(l[a+0]=p,l[a+1]=b,l[a+2]=x,l[a+3]=w,l[a+4]=S,l[a+5]=I,!0):!1}else{let y=a+8,v=r[a+6],p=y+h,b=v+h,x=g,w=!1,S=!1;e?x||(w=e.has(p),S=e.has(b),x=!w&&!S):(w=!0,S=!0);let I=x||w,A=x||S,R=!1;I&&(R=u(y,h,x));let F=!1;A&&(F=u(v,h,x));let _=R||F;if(_)for(let P=0;P<3;P++){let M=y+P,C=v+P,B=l[M],W=l[M+3],X=l[C],Z=l[C+3];l[a+P]=B<X?B:X,l[a+P+3]=W>Z?W:Z}return _}}}function K(o,e,t,i,n){let s,r,c,l,m,f,u=1/t.direction.x,a=1/t.direction.y,h=1/t.direction.z,g=t.origin.x,T=t.origin.y,d=t.origin.z,y=e[o],v=e[o+3],p=e[o+1],b=e[o+3+1],x=e[o+2],w=e[o+3+2];return u>=0?(s=(y-g)*u,r=(v-g)*u):(s=(v-g)*u,r=(y-g)*u),a>=0?(c=(p-T)*a,l=(b-T)*a):(c=(b-T)*a,l=(p-T)*a),s>l||c>r||((c>s||isNaN(s))&&(s=c),(l<r||isNaN(r))&&(r=l),h>=0?(m=(x-d)*h,f=(w-d)*h):(m=(w-d)*h,f=(x-d)*h),s>f||m>r)?!1:((m>s||s!==s)&&(s=m),(f<r||r!==r)&&(r=f),s<=n&&r>=i)}function eo(o,e,t,i,n,s,r,c){let{geometry:l,_indirectBuffer:m}=o;for(let f=i,u=i+n;f<u;f++){let a=m?m[f]:f;Ee(l,e,t,a,s,r,c)}}function to(o,e,t,i,n,s,r){let{geometry:c,_indirectBuffer:l}=o,m=1/0,f=null;for(let u=i,a=i+n;u<a;u++){let h;h=Ee(c,e,t,l?l[u]:u,null,s,r),h&&h.distance<m&&(f=h,m=h.distance)}return f}function io(o,e,t,i,n,s,r){let{geometry:c}=t,{index:l}=c,m=c.attributes.position;for(let f=o,u=e+o;f<u;f++){let a;if(a=t.resolveTriangleIndex(f),L(r,a*3,l,m),r.needsUpdate=!0,i(r,a,n,s))return!0}return!1}function ro(o,e,t,i,n,s,r){D.setBuffer(o._roots[e]),ki(0,o,t,i,n,s,r),D.clearBuffer()}function ki(o,e,t,i,n,s,r){let{float32Array:c,uint16Array:l,uint32Array:m}=D,f=o*2;if(N(f,l)){let a=z(o,m),h=O(f,l);Qr(e,t,i,a,h,n,s,r)}else{let a=U(o);K(a,c,i,s,r)&&ki(a,e,t,i,n,s,r);let h=H(o,m);K(h,c,i,s,r)&&ki(h,e,t,i,n,s,r)}}var _s=["x","y","z"];function oo(o,e,t,i,n,s){D.setBuffer(o._roots[e]);let r=Hi(0,o,t,i,n,s);return D.clearBuffer(),r}function Hi(o,e,t,i,n,s){let{float32Array:r,uint16Array:c,uint32Array:l}=D,m=o*2;if(N(m,c)){let u=z(o,l),a=O(m,c);return Kr(e,t,i,u,a,n,s)}else{let u=Me(o,l),a=_s[u],g=i.direction[a]>=0,T,d;g?(T=U(o),d=H(o,l)):(T=H(o,l),d=U(o));let v=K(T,r,i,n,s)?Hi(T,e,t,i,n,s):null;if(v){let x=v.point[a];if(g?x<=r[d+u]:x>=r[d+u+3])return v}let b=K(d,r,i,n,s)?Hi(d,e,t,i,n,s):null;return v&&b?v.distance<=b.distance?v:b:v||b||null}}import{Box3 as As,Matrix4 as Is}from"./three.module.js";var Ft=new As,Le=new V,Ne=new V,it=new Is,no=new k,Mt=new k;function so(o,e,t,i){D.setBuffer(o._roots[e]);let n=Ui(0,o,t,i);return D.clearBuffer(),n}function Ui(o,e,t,i,n=null){let{float32Array:s,uint16Array:r,uint32Array:c}=D,l=o*2;if(n===null&&(t.boundingBox||t.computeBoundingBox(),no.set(t.boundingBox.min,t.boundingBox.max,i),n=no),N(l,r)){let f=e.geometry,u=f.index,a=f.attributes.position,h=t.index,g=t.attributes.position,T=z(o,c),d=O(l,r);if(it.copy(i).invert(),t.boundsTree)return E(o,s,Mt),Mt.matrix.copy(it),Mt.needsUpdate=!0,t.boundsTree.shapecast({intersectsBounds:v=>Mt.intersectsBox(v),intersectsTriangle:v=>{v.a.applyMatrix4(i),v.b.applyMatrix4(i),v.c.applyMatrix4(i),v.needsUpdate=!0;for(let p=T*3,b=(d+T)*3;p<b;p+=3)if(L(Ne,p,u,a),Ne.needsUpdate=!0,v.intersectsTriangle(Ne))return!0;return!1}});{let y=q(t);for(let v=T*3,p=(d+T)*3;v<p;v+=3){L(Le,v,u,a),Le.a.applyMatrix4(it),Le.b.applyMatrix4(it),Le.c.applyMatrix4(it),Le.needsUpdate=!0;for(let b=0,x=y*3;b<x;b+=3)if(L(Ne,b,h,g),Ne.needsUpdate=!0,Le.intersectsTriangle(Ne))return!0}}}else{let f=o+8,u=c[o+6];return E(f,s,Ft),!!(n.intersectsBox(Ft)&&Ui(f,e,t,i,n)||(E(u,s,Ft),n.intersectsBox(Ft)&&Ui(u,e,t,i,n)))}}import{Matrix4 as Rs,Vector3 as Dt}from"./three.module.js";var Ct=new Rs,Vi=new k,rt=new k,Ps=new Dt,Fs=new Dt,Ms=new Dt,Cs=new Dt;function ao(o,e,t,i={},n={},s=0,r=1/0){e.boundingBox||e.computeBoundingBox(),Vi.set(e.boundingBox.min,e.boundingBox.max,t),Vi.needsUpdate=!0;let c=o.geometry,l=c.attributes.position,m=c.index,f=e.attributes.position,u=e.index,a=G.getPrimitive(),h=G.getPrimitive(),g=Ps,T=Fs,d=null,y=null;n&&(d=Ms,y=Cs);let v=1/0,p=null,b=null;return Ct.copy(t).invert(),rt.matrix.copy(Ct),o.shapecast({boundsTraverseOrder:x=>Vi.distanceToBox(x),intersectsBounds:(x,w,S)=>S<v&&S<r?(w&&(rt.min.copy(x.min),rt.max.copy(x.max),rt.needsUpdate=!0),!0):!1,intersectsRange:(x,w)=>{if(e.boundsTree)return e.boundsTree.shapecast({boundsTraverseOrder:I=>rt.distanceToBox(I),intersectsBounds:(I,A,R)=>R<v&&R<r,intersectsRange:(I,A)=>{for(let R=I,F=I+A;R<F;R++){L(h,3*R,u,f),h.a.applyMatrix4(t),h.b.applyMatrix4(t),h.c.applyMatrix4(t),h.needsUpdate=!0;for(let _=x,P=x+w;_<P;_++){L(a,3*_,m,l),a.needsUpdate=!0;let M=a.distanceToTriangle(h,g,d);if(M<v&&(T.copy(g),y&&y.copy(d),v=M,p=_,b=R),M<s)return!0}}}});{let S=q(e);for(let I=0,A=S;I<A;I++){L(h,3*I,u,f),h.a.applyMatrix4(t),h.b.applyMatrix4(t),h.c.applyMatrix4(t),h.needsUpdate=!0;for(let R=x,F=x+w;R<F;R++){L(a,3*R,m,l),a.needsUpdate=!0;let _=a.distanceToTriangle(h,g,d);if(_<v&&(T.copy(g),y&&y.copy(d),v=_,p=R,b=I),_<s)return!0}}}}}),G.releasePrimitive(a),G.releasePrimitive(h),v===1/0?null:(i.point?i.point.copy(T):i.point=T.clone(),i.distance=v,i.faceIndex=p,n&&(n.point?n.point.copy(y):n.point=y.clone(),n.point.applyMatrix4(Ct),T.applyMatrix4(Ct),n.distance=T.sub(n.point).length(),n.faceIndex=b),i)}function co(o,e=null){e&&Array.isArray(e)&&(e=new Set(e));let t=o.geometry,i=t.index?t.index.array:null,n=t.attributes.position,s,r,c,l,m=0,f=o._roots;for(let a=0,h=f.length;a<h;a++)s=f[a],r=new Uint32Array(s),c=new Uint16Array(s),l=new Float32Array(s),u(0,m),m+=s.byteLength;function u(a,h,g=!1){let T=a*2;if(c[T+15]===65535){let y=r[a+6],v=c[T+14],p=1/0,b=1/0,x=1/0,w=-1/0,S=-1/0,I=-1/0;for(let A=y,R=y+v;A<R;A++){let F=3*o.resolveTriangleIndex(A);for(let _=0;_<3;_++){let P=F+_;P=i?i[P]:P;let M=n.getX(P),C=n.getY(P),B=n.getZ(P);M<p&&(p=M),M>w&&(w=M),C<b&&(b=C),C>S&&(S=C),B<x&&(x=B),B>I&&(I=B)}}return l[a+0]!==p||l[a+1]!==b||l[a+2]!==x||l[a+3]!==w||l[a+4]!==S||l[a+5]!==I?(l[a+0]=p,l[a+1]=b,l[a+2]=x,l[a+3]=w,l[a+4]=S,l[a+5]=I,!0):!1}else{let y=a+8,v=r[a+6],p=y+h,b=v+h,x=g,w=!1,S=!1;e?x||(w=e.has(p),S=e.has(b),x=!w&&!S):(w=!0,S=!0);let I=x||w,A=x||S,R=!1;I&&(R=u(y,h,x));let F=!1;A&&(F=u(v,h,x));let _=R||F;if(_)for(let P=0;P<3;P++){let M=y+P,C=v+P,B=l[M],W=l[M+3],X=l[C],Z=l[C+3];l[a+P]=B<X?B:X,l[a+P+3]=W>Z?W:Z}return _}}}function lo(o,e,t,i,n,s,r){D.setBuffer(o._roots[e]),Wi(0,o,t,i,n,s,r),D.clearBuffer()}function Wi(o,e,t,i,n,s,r){let{float32Array:c,uint16Array:l,uint32Array:m}=D,f=o*2;if(N(f,l)){let a=z(o,m),h=O(f,l);eo(e,t,i,a,h,n,s,r)}else{let a=U(o);K(a,c,i,s,r)&&Wi(a,e,t,i,n,s,r);let h=H(o,m);K(h,c,i,s,r)&&Wi(h,e,t,i,n,s,r)}}var Ds=["x","y","z"];function uo(o,e,t,i,n,s){D.setBuffer(o._roots[e]);let r=Gi(0,o,t,i,n,s);return D.clearBuffer(),r}function Gi(o,e,t,i,n,s){let{float32Array:r,uint16Array:c,uint32Array:l}=D,m=o*2;if(N(m,c)){let u=z(o,l),a=O(m,c);return to(e,t,i,u,a,n,s)}else{let u=Me(o,l),a=Ds[u],g=i.direction[a]>=0,T,d;g?(T=U(o),d=H(o,l)):(T=H(o,l),d=U(o));let v=K(T,r,i,n,s)?Gi(T,e,t,i,n,s):null;if(v){let x=v.point[a];if(g?x<=r[d+u]:x>=r[d+u+3])return v}let b=K(d,r,i,n,s)?Gi(d,e,t,i,n,s):null;return v&&b?v.distance<=b.distance?v:b:v||b||null}}import{Box3 as Bs,Matrix4 as Es}from"./three.module.js";var Bt=new Bs,ze=new V,Oe=new V,ot=new Es,fo=new k,Et=new k;function mo(o,e,t,i){D.setBuffer(o._roots[e]);let n=qi(0,o,t,i);return D.clearBuffer(),n}function qi(o,e,t,i,n=null){let{float32Array:s,uint16Array:r,uint32Array:c}=D,l=o*2;if(n===null&&(t.boundingBox||t.computeBoundingBox(),fo.set(t.boundingBox.min,t.boundingBox.max,i),n=fo),N(l,r)){let f=e.geometry,u=f.index,a=f.attributes.position,h=t.index,g=t.attributes.position,T=z(o,c),d=O(l,r);if(ot.copy(i).invert(),t.boundsTree)return E(o,s,Et),Et.matrix.copy(ot),Et.needsUpdate=!0,t.boundsTree.shapecast({intersectsBounds:v=>Et.intersectsBox(v),intersectsTriangle:v=>{v.a.applyMatrix4(i),v.b.applyMatrix4(i),v.c.applyMatrix4(i),v.needsUpdate=!0;for(let p=T,b=d+T;p<b;p++)if(L(Oe,3*e.resolveTriangleIndex(p),u,a),Oe.needsUpdate=!0,v.intersectsTriangle(Oe))return!0;return!1}});{let y=q(t);for(let v=T,p=d+T;v<p;v++){let b=e.resolveTriangleIndex(v);L(ze,3*b,u,a),ze.a.applyMatrix4(ot),ze.b.applyMatrix4(ot),ze.c.applyMatrix4(ot),ze.needsUpdate=!0;for(let x=0,w=y*3;x<w;x+=3)if(L(Oe,x,h,g),Oe.needsUpdate=!0,ze.intersectsTriangle(Oe))return!0}}}else{let f=o+8,u=c[o+6];return E(f,s,Bt),!!(n.intersectsBox(Bt)&&qi(f,e,t,i,n)||(E(u,s,Bt),n.intersectsBox(Bt)&&qi(u,e,t,i,n)))}}import{Matrix4 as Ls,Vector3 as Nt}from"./three.module.js";var Lt=new Ls,$i=new k,nt=new k,Ns=new Nt,zs=new Nt,Os=new Nt,ks=new Nt;function ho(o,e,t,i={},n={},s=0,r=1/0){e.boundingBox||e.computeBoundingBox(),$i.set(e.boundingBox.min,e.boundingBox.max,t),$i.needsUpdate=!0;let c=o.geometry,l=c.attributes.position,m=c.index,f=e.attributes.position,u=e.index,a=G.getPrimitive(),h=G.getPrimitive(),g=Ns,T=zs,d=null,y=null;n&&(d=Os,y=ks);let v=1/0,p=null,b=null;return Lt.copy(t).invert(),nt.matrix.copy(Lt),o.shapecast({boundsTraverseOrder:x=>$i.distanceToBox(x),intersectsBounds:(x,w,S)=>S<v&&S<r?(w&&(nt.min.copy(x.min),nt.max.copy(x.max),nt.needsUpdate=!0),!0):!1,intersectsRange:(x,w)=>{if(e.boundsTree){let S=e.boundsTree;return S.shapecast({boundsTraverseOrder:I=>nt.distanceToBox(I),intersectsBounds:(I,A,R)=>R<v&&R<r,intersectsRange:(I,A)=>{for(let R=I,F=I+A;R<F;R++){let _=S.resolveTriangleIndex(R);L(h,3*_,u,f),h.a.applyMatrix4(t),h.b.applyMatrix4(t),h.c.applyMatrix4(t),h.needsUpdate=!0;for(let P=x,M=x+w;P<M;P++){let C=o.resolveTriangleIndex(P);L(a,3*C,m,l),a.needsUpdate=!0;let B=a.distanceToTriangle(h,g,d);if(B<v&&(T.copy(g),y&&y.copy(d),v=B,p=P,b=R),B<s)return!0}}}})}else{let S=q(e);for(let I=0,A=S;I<A;I++){L(h,3*I,u,f),h.a.applyMatrix4(t),h.b.applyMatrix4(t),h.c.applyMatrix4(t),h.needsUpdate=!0;for(let R=x,F=x+w;R<F;R++){let _=o.resolveTriangleIndex(R);L(a,3*_,m,l),a.needsUpdate=!0;let P=a.distanceToTriangle(h,g,d);if(P<v&&(T.copy(g),y&&y.copy(d),v=P,p=R,b=I),P<s)return!0}}}}}),G.releasePrimitive(a),G.releasePrimitive(h),v===1/0?null:(i.point?i.point.copy(T):i.point=T.clone(),i.distance=v,i.faceIndex=p,n&&(n.point?n.point.copy(y):n.point=y.clone(),n.point.applyMatrix4(Lt),T.applyMatrix4(Lt),n.distance=T.sub(n.point).length(),n.faceIndex=b),i)}function po(){return typeof SharedArrayBuffer<"u"}import{Box3 as at,Matrix4 as Hs}from"./three.module.js";var st=new D.constructor,zt=new D.constructor,fe=new le(()=>new at),ke=new at,He=new at,Yi=new at,ji=new at,Xi=!1;function go(o,e,t,i){if(Xi)throw new Error("MeshBVH: Recursive calls to bvhcast not supported.");Xi=!0;let n=o._roots,s=e._roots,r,c=0,l=0,m=new Hs().copy(t).invert();for(let f=0,u=n.length;f<u;f++){st.setBuffer(n[f]),l=0;let a=fe.getPrimitive();E(0,st.float32Array,a),a.applyMatrix4(m);for(let h=0,g=s.length;h<g&&(zt.setBuffer(s[h]),r=ee(0,0,t,m,i,c,l,0,0,a),zt.clearBuffer(),l+=s[h].length,!r);h++);if(fe.releasePrimitive(a),st.clearBuffer(),c+=n[f].length,r)break}return Xi=!1,r}function ee(o,e,t,i,n,s=0,r=0,c=0,l=0,m=null,f=!1){let u,a;f?(u=zt,a=st):(u=st,a=zt);let h=u.float32Array,g=u.uint32Array,T=u.uint16Array,d=a.float32Array,y=a.uint32Array,v=a.uint16Array,p=o*2,b=e*2,x=N(p,T),w=N(b,v),S=!1;if(w&&x)f?S=n(z(e,y),O(e*2,v),z(o,g),O(o*2,T),l,r+e,c,s+o):S=n(z(o,g),O(o*2,T),z(e,y),O(e*2,v),c,s+o,l,r+e);else if(w){let I=fe.getPrimitive();E(e,d,I),I.applyMatrix4(t);let A=U(o),R=H(o,g);E(A,h,ke),E(R,h,He);let F=I.intersectsBox(ke),_=I.intersectsBox(He);S=F&&ee(e,A,i,t,n,r,s,l,c+1,I,!f)||_&&ee(e,R,i,t,n,r,s,l,c+1,I,!f),fe.releasePrimitive(I)}else{let I=U(e),A=H(e,y);E(I,d,Yi),E(A,d,ji);let R=m.intersectsBox(Yi),F=m.intersectsBox(ji);if(R&&F)S=ee(o,I,t,i,n,s,r,c,l+1,m,f)||ee(o,A,t,i,n,s,r,c,l+1,m,f);else if(R)if(x)S=ee(o,I,t,i,n,s,r,c,l+1,m,f);else{let _=fe.getPrimitive();_.copy(Yi).applyMatrix4(t);let P=U(o),M=H(o,g);E(P,h,ke),E(M,h,He);let C=_.intersectsBox(ke),B=_.intersectsBox(He);S=C&&ee(I,P,i,t,n,r,s,l,c+1,_,!f)||B&&ee(I,M,i,t,n,r,s,l,c+1,_,!f),fe.releasePrimitive(_)}else if(F)if(x)S=ee(o,A,t,i,n,s,r,c,l+1,m,f);else{let _=fe.getPrimitive();_.copy(ji).applyMatrix4(t);let P=U(o),M=H(o,g);E(P,h,ke),E(M,h,He);let C=_.intersectsBox(ke),B=_.intersectsBox(He);S=C&&ee(A,P,i,t,n,r,s,l,c+1,_,!f)||B&&ee(A,M,i,t,n,r,s,l,c+1,_,!f),fe.releasePrimitive(_)}}return S}var Ot=new k,xo=new yo,Vs={strategy:0,maxDepth:40,maxLeafTris:10,useSharedArrayBuffer:!1,setBoundingBox:!0,onProgress:null,indirect:!1,verbose:!0,range:null},ct=class o{static serialize(e,t={}){t={cloneBuffers:!0,...t};let i=e.geometry,n=e._roots,s=e._indirectBuffer,r=i.getIndex(),c;return t.cloneBuffers?c={roots:n.map(l=>l.slice()),index:r?r.array.slice():null,indirectBuffer:s?s.slice():null}:c={roots:n,index:r?r.array:null,indirectBuffer:s},c}static deserialize(e,t,i={}){i={setIndex:!0,indirect:!!e.indirectBuffer,...i};let{index:n,roots:s,indirectBuffer:r}=e,c=new o(t,{...i,[vt]:!0});if(c._roots=s,c._indirectBuffer=r||null,i.setIndex){let l=t.getIndex();if(l===null){let m=new Us(e.index,1,!1);t.setIndex(m)}else l.array!==n&&(l.array.set(n),l.needsUpdate=!0)}return c}get indirect(){return!!this._indirectBuffer}constructor(e,t={}){if(e.isBufferGeometry){if(e.index&&e.index.isInterleavedBufferAttribute)throw new Error("MeshBVH: InterleavedBufferAttribute is not supported for the index attribute.")}else throw new Error("MeshBVH: Only BufferGeometries are supported.");if(t=Object.assign({...Vs,[vt]:!1},t),t.useSharedArrayBuffer&&!po())throw new Error("MeshBVH: SharedArrayBuffer is not available.");this.geometry=e,this._roots=null,this._indirectBuffer=null,t[vt]||(zr(this,t),!e.boundingBox&&t.setBoundingBox&&(e.boundingBox=this.getBoundingBox(new yo))),this.resolveTriangleIndex=t.indirect?i=>this._indirectBuffer[i]:i=>i}refit(e=null){return(this.indirect?co:Jr)(this,e)}traverse(e,t=0){let i=this._roots[t],n=new Uint32Array(i),s=new Uint16Array(i);r(0);function r(c,l=0){let m=c*2,f=s[m+15]===65535;if(f){let u=n[c+6],a=s[m+14];e(l,f,new Float32Array(i,c*4,6),u,a)}else{let u=c+32/4,a=n[c+6],h=n[c+7];e(l,f,new Float32Array(i,c*4,6),h)||(r(u,l+1),r(a,l+1))}}}raycast(e,t=vo,i=0,n=1/0){let s=this._roots,r=this.geometry,c=[],l=t.isMaterial,m=Array.isArray(t),f=r.groups,u=l?t.side:t,a=this.indirect?lo:ro;for(let h=0,g=s.length;h<g;h++){let T=m?t[f[h].materialIndex].side:u,d=c.length;if(a(this,h,T,e,c,i,n),m){let y=f[h].materialIndex;for(let v=d,p=c.length;v<p;v++)c[v].face.materialIndex=y}}return c}raycastFirst(e,t=vo,i=0,n=1/0){let s=this._roots,r=this.geometry,c=t.isMaterial,l=Array.isArray(t),m=null,f=r.groups,u=c?t.side:t,a=this.indirect?uo:oo;for(let h=0,g=s.length;h<g;h++){let T=l?t[f[h].materialIndex].side:u,d=a(this,h,T,e,i,n);d!=null&&(m==null||d.distance<m.distance)&&(m=d,l&&(d.face.materialIndex=f[h].materialIndex))}return m}intersectsGeometry(e,t){let i=!1,n=this._roots,s=this.indirect?mo:so;for(let r=0,c=n.length;r<c&&(i=s(this,r,e,t),!i);r++);return i}shapecast(e){let t=G.getPrimitive(),i=this.indirect?io:Zr,{boundsTraverseOrder:n,intersectsBounds:s,intersectsRange:r,intersectsTriangle:c}=e;if(r&&c){let u=r;r=(a,h,g,T,d)=>u(a,h,g,T,d)?!0:i(a,h,this,c,g,T,t)}else r||(c?r=(u,a,h,g)=>i(u,a,this,c,h,g,t):r=(u,a,h)=>h);let l=!1,m=0,f=this._roots;for(let u=0,a=f.length;u<a;u++){let h=f[u];if(l=Wr(this,u,s,r,n,m),l)break;m+=h.byteLength}return G.releasePrimitive(t),l}bvhcast(e,t,i){let{intersectsRanges:n,intersectsTriangles:s}=i,r=G.getPrimitive(),c=this.geometry.index,l=this.geometry.attributes.position,m=this.indirect?g=>{let T=this.resolveTriangleIndex(g);L(r,T*3,c,l)}:g=>{L(r,g*3,c,l)},f=G.getPrimitive(),u=e.geometry.index,a=e.geometry.attributes.position,h=e.indirect?g=>{let T=e.resolveTriangleIndex(g);L(f,T*3,u,a)}:g=>{L(f,g*3,u,a)};if(s){let g=(T,d,y,v,p,b,x,w)=>{for(let S=y,I=y+v;S<I;S++){h(S),f.a.applyMatrix4(t),f.b.applyMatrix4(t),f.c.applyMatrix4(t),f.needsUpdate=!0;for(let A=T,R=T+d;A<R;A++)if(m(A),r.needsUpdate=!0,s(r,f,A,S,p,b,x,w))return!0}return!1};if(n){let T=n;n=function(d,y,v,p,b,x,w,S){return T(d,y,v,p,b,x,w,S)?!0:g(d,y,v,p,b,x,w,S)}}else n=g}return go(this,e,t,n)}intersectsBox(e,t){return Ot.set(e.min,e.max,t),Ot.needsUpdate=!0,this.shapecast({intersectsBounds:i=>Ot.intersectsBox(i),intersectsTriangle:i=>Ot.intersectsTriangle(i)})}intersectsSphere(e){return this.shapecast({intersectsBounds:t=>e.intersectsBox(t),intersectsTriangle:t=>t.intersectsSphere(e)})}closestPointToGeometry(e,t,i={},n={},s=0,r=1/0){return(this.indirect?ho:ao)(this,e,t,i,n,s,r)}closestPointToPoint(e,t={},i=0,n=1/0){return qr(this,e,t,i,n)}getBoundingBox(e){return e.makeEmpty(),this._roots.forEach(i=>{E(0,new Float32Array(i),xo),e.union(xo)}),e}};import{DataTexture as _o,FloatType as Zs,UnsignedIntType as Js,RGBAFormat as ea,RGIntegerFormat as ta,NearestFilter as Vt,BufferAttribute as ia}from"./three.module.js";import{DataTexture as Ws,FloatType as kt,IntType as Qi,UnsignedIntType as Ht,ByteType as bo,UnsignedByteType as To,ShortType as Gs,UnsignedShortType as qs,RedFormat as $s,RGFormat as Ys,RGBAFormat as Ki,RedIntegerFormat as js,RGIntegerFormat as Xs,RGBAIntegerFormat as Zi,NearestFilter as wo}from"./three.module.js";function Qs(o){switch(o){case 1:return"R";case 2:return"RG";case 3:return"RGBA";case 4:return"RGBA"}throw new Error}function Ks(o){switch(o){case 1:return $s;case 2:return Ys;case 3:return Ki;case 4:return Ki}}function So(o){switch(o){case 1:return js;case 2:return Xs;case 3:return Zi;case 4:return Zi}}var Ut=class extends Ws{constructor(){super(),this.minFilter=wo,this.magFilter=wo,this.generateMipmaps=!1,this.overrideItemSize=null,this._forcedType=null}updateFrom(e){let t=this.overrideItemSize,i=e.itemSize,n=e.count;if(t!==null){if(i*n%t!==0)throw new Error("VertexAttributeTexture: overrideItemSize must divide evenly into buffer length.");e.itemSize=t,e.count=n*i/t}let s=e.itemSize,r=e.count,c=e.normalized,l=e.array.constructor,m=l.BYTES_PER_ELEMENT,f=this._forcedType,u=s;if(f===null)switch(l){case Float32Array:f=kt;break;case Uint8Array:case Uint16Array:case Uint32Array:f=Ht;break;case Int8Array:case Int16Array:case Int32Array:f=Qi;break}let a,h,g,T,d=Qs(s);switch(f){case kt:g=1,h=Ks(s),c&&m===1?(T=l,d+="8",l===Uint8Array?a=To:(a=bo,d+="_SNORM")):(T=Float32Array,d+="32F",a=kt);break;case Qi:d+=m*8+"I",g=c?Math.pow(2,l.BYTES_PER_ELEMENT*8-1):1,h=So(s),m===1?(T=Int8Array,a=bo):m===2?(T=Int16Array,a=Gs):(T=Int32Array,a=Qi);break;case Ht:d+=m*8+"UI",g=c?Math.pow(2,l.BYTES_PER_ELEMENT*8-1):1,h=So(s),m===1?(T=Uint8Array,a=To):m===2?(T=Uint16Array,a=qs):(T=Uint32Array,a=Ht);break}u===3&&(h===Ki||h===Zi)&&(u=4);let y=Math.ceil(Math.sqrt(r))||1,v=u*y*y,p=new T(v),b=e.normalized;e.normalized=!1;for(let x=0;x<r;x++){let w=u*x;p[w]=e.getX(x)/g,s>=2&&(p[w+1]=e.getY(x)/g),s>=3&&(p[w+2]=e.getZ(x)/g,u===4&&(p[w+3]=1)),s>=4&&(p[w+3]=e.getW(x)/g)}e.normalized=b,this.internalFormat=d,this.format=h,this.type=a,this.image.width=y,this.image.height=y,this.image.data=p,this.needsUpdate=!0,this.dispose(),e.itemSize=i,e.count=n}},Ue=class extends Ut{constructor(){super(),this._forcedType=Ht}};var Ve=class extends Ut{constructor(){super(),this._forcedType=kt}};var Wt=class{constructor(){this.index=new Ue,this.position=new Ve,this.bvhBounds=new _o,this.bvhContents=new _o,this._cachedIndexAttr=null,this.index.overrideItemSize=3}updateFrom(e){let{geometry:t}=e;if(oa(e,this.bvhBounds,this.bvhContents),this.position.updateFrom(t.attributes.position),e.indirect){let i=e._indirectBuffer;if(this._cachedIndexAttr===null||this._cachedIndexAttr.count!==i.length)if(t.index)this._cachedIndexAttr=t.index.clone();else{let n=Pi(Ri(t));this._cachedIndexAttr=new ia(n,1,!1)}ra(t,i,this._cachedIndexAttr),this.index.updateFrom(this._cachedIndexAttr)}else this.index.updateFrom(t.index)}dispose(){let{index:e,position:t,bvhBounds:i,bvhContents:n}=this;e&&e.dispose(),t&&t.dispose(),i&&i.dispose(),n&&n.dispose()}};function ra(o,e,t){let i=t.array,n=o.index?o.index.array:null;for(let s=0,r=e.length;s<r;s++){let c=3*s,l=3*e[s];for(let m=0;m<3;m++)i[c+m]=n?n[l+m]:l+m}}function oa(o,e,t){let i=o._roots;if(i.length!==1)throw new Error("MeshBVHUniformStruct: Multi-root BVHs not supported.");let n=i[0],s=new Uint16Array(n),r=new Uint32Array(n),c=new Float32Array(n),l=n.byteLength/32,m=2*Math.ceil(Math.sqrt(l/2)),f=new Float32Array(4*m*m),u=Math.ceil(Math.sqrt(l)),a=new Uint32Array(2*u*u);for(let h=0;h<l;h++){let g=h*32/4,T=g*2,d=g;for(let y=0;y<3;y++)f[8*h+0+y]=c[d+0+y],f[8*h+4+y]=c[d+3+y];if(N(T,s)){let y=O(T,s),v=z(g,r),p=4294901760|y;a[h*2+0]=p,a[h*2+1]=v}else{let y=4*H(g,r)/32,v=Me(g,r);a[h*2+0]=v,a[h*2+1]=y}}e.image.data=f,e.image.width=m,e.image.height=m,e.format=ea,e.type=Zs,e.internalFormat="RGBA32F",e.minFilter=Vt,e.magFilter=Vt,e.generateMipmaps=!1,e.needsUpdate=!0,e.dispose(),t.image.data=a,t.image.width=u,t.image.height=u,t.format=ta,t.type=Js,t.internalFormat="RG32UI",t.minFilter=Vt,t.magFilter=Vt,t.generateMipmaps=!1,t.needsUpdate=!0,t.dispose()}var ye={};ts(ye,{bvh_distance_functions:()=>Ao,bvh_ray_functions:()=>er,bvh_struct_definitions:()=>Io,common_functions:()=>Ji});var Ji=`

// A stack of uint32 indices can can store the indices for
// a perfectly balanced tree with a depth up to 31. Lower stack
// depth gets higher performance.
//
// However not all trees are balanced. Best value to set this to
// is the trees max depth.
#ifndef BVH_STACK_DEPTH
#define BVH_STACK_DEPTH 60
#endif

#ifndef INFINITY
#define INFINITY 1e20
#endif

// Utilities
uvec4 uTexelFetch1D( usampler2D tex, uint index ) {

    uint width = uint( textureSize( tex, 0 ).x );
    uvec2 uv;
    uv.x = index % width;
    uv.y = index / width;

    return texelFetch( tex, ivec2( uv ), 0 );

}

ivec4 iTexelFetch1D( isampler2D tex, uint index ) {

    uint width = uint( textureSize( tex, 0 ).x );
    uvec2 uv;
    uv.x = index % width;
    uv.y = index / width;

    return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 texelFetch1D( sampler2D tex, uint index ) {

    uint width = uint( textureSize( tex, 0 ).x );
    uvec2 uv;
    uv.x = index % width;
    uv.y = index / width;

    return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 textureSampleBarycoord( sampler2D tex, vec3 barycoord, uvec3 faceIndices ) {

    return
        barycoord.x * texelFetch1D( tex, faceIndices.x ) +
        barycoord.y * texelFetch1D( tex, faceIndices.y ) +
        barycoord.z * texelFetch1D( tex, faceIndices.z );

}

void ndcToCameraRay(
    vec2 coord, mat4 cameraWorld, mat4 invProjectionMatrix,
    out vec3 rayOrigin, out vec3 rayDirection
) {

    // get camera look direction and near plane for camera clipping
    vec4 lookDirection = cameraWorld * vec4( 0.0, 0.0, - 1.0, 0.0 );
    vec4 nearVector = invProjectionMatrix * vec4( 0.0, 0.0, - 1.0, 1.0 );
    float near = abs( nearVector.z / nearVector.w );

    // get the camera direction and position from camera matrices
    vec4 origin = cameraWorld * vec4( 0.0, 0.0, 0.0, 1.0 );
    vec4 direction = invProjectionMatrix * vec4( coord, 0.5, 1.0 );
    direction /= direction.w;
    direction = cameraWorld * direction - origin;

    // slide the origin along the ray until it sits at the near clip plane position
    origin.xyz += direction.xyz * near / dot( direction, lookDirection );

    rayOrigin = origin.xyz;
    rayDirection = direction.xyz;

}
`;var Ao=`

float dot2( vec3 v ) {

    return dot( v, v );

}

// https://www.shadertoy.com/view/ttfGWl
vec3 closestPointToTriangle( vec3 p, vec3 v0, vec3 v1, vec3 v2, out vec3 barycoord ) {

    vec3 v10 = v1 - v0;
    vec3 v21 = v2 - v1;
    vec3 v02 = v0 - v2;

    vec3 p0 = p - v0;
    vec3 p1 = p - v1;
    vec3 p2 = p - v2;

    vec3 nor = cross( v10, v02 );

    // method 2, in barycentric space
    vec3  q = cross( nor, p0 );
    float d = 1.0 / dot2( nor );
    float u = d * dot( q, v02 );
    float v = d * dot( q, v10 );
    float w = 1.0 - u - v;

    if( u < 0.0 ) {

        w = clamp( dot( p2, v02 ) / dot2( v02 ), 0.0, 1.0 );
        u = 0.0;
        v = 1.0 - w;

    } else if( v < 0.0 ) {

        u = clamp( dot( p0, v10 ) / dot2( v10 ), 0.0, 1.0 );
        v = 0.0;
        w = 1.0 - u;

    } else if( w < 0.0 ) {

        v = clamp( dot( p1, v21 ) / dot2( v21 ), 0.0, 1.0 );
        w = 0.0;
        u = 1.0 - v;

    }

    barycoord = vec3( u, v, w );
    return u * v1 + v * v2 + w * v0;

}

float distanceToTriangles(
    // geometry info and triangle range
    sampler2D positionAttr, usampler2D indexAttr, uint offset, uint count,

    // point and cut off range
    vec3 point, float closestDistanceSquared,

    // outputs
    inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord, inout float side, inout vec3 outPoint
) {

    bool found = false;
    vec3 localBarycoord;
    for ( uint i = offset, l = offset + count; i < l; i ++ ) {

        uvec3 indices = uTexelFetch1D( indexAttr, i ).xyz;
        vec3 a = texelFetch1D( positionAttr, indices.x ).rgb;
        vec3 b = texelFetch1D( positionAttr, indices.y ).rgb;
        vec3 c = texelFetch1D( positionAttr, indices.z ).rgb;

        // get the closest point and barycoord
        vec3 closestPoint = closestPointToTriangle( point, a, b, c, localBarycoord );
        vec3 delta = point - closestPoint;
        float sqDist = dot2( delta );
        if ( sqDist < closestDistanceSquared ) {

            // set the output results
            closestDistanceSquared = sqDist;
            faceIndices = uvec4( indices.xyz, i );
            faceNormal = normalize( cross( a - b, b - c ) );
            barycoord = localBarycoord;
            outPoint = closestPoint;
            side = sign( dot( faceNormal, delta ) );

        }

    }

    return closestDistanceSquared;

}

float distanceSqToBounds( vec3 point, vec3 boundsMin, vec3 boundsMax ) {

    vec3 clampedPoint = clamp( point, boundsMin, boundsMax );
    vec3 delta = point - clampedPoint;
    return dot( delta, delta );

}

float distanceSqToBVHNodeBoundsPoint( vec3 point, sampler2D bvhBounds, uint currNodeIndex ) {

    uint cni2 = currNodeIndex * 2u;
    vec3 boundsMin = texelFetch1D( bvhBounds, cni2 ).xyz;
    vec3 boundsMax = texelFetch1D( bvhBounds, cni2 + 1u ).xyz;
    return distanceSqToBounds( point, boundsMin, boundsMax );

}

// use a macro to hide the fact that we need to expand the struct into separate fields
#define	bvhClosestPointToPoint(		bvh,		point, maxDistance, faceIndices, faceNormal, barycoord, side, outPoint	)	_bvhClosestPointToPoint(		bvh.position, bvh.index, bvh.bvhBounds, bvh.bvhContents,		point, maxDistance, faceIndices, faceNormal, barycoord, side, outPoint	)

float _bvhClosestPointToPoint(
    // bvh info
    sampler2D bvh_position, usampler2D bvh_index, sampler2D bvh_bvhBounds, usampler2D bvh_bvhContents,

    // point to check
    vec3 point, float maxDistance,

    // output variables
    inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
    inout float side, inout vec3 outPoint
 ) {

    // stack needs to be twice as long as the deepest tree we expect because
    // we push both the left and right child onto the stack every traversal
    int ptr = 0;
    uint stack[ BVH_STACK_DEPTH ];
    stack[ 0 ] = 0u;

    float closestDistanceSquared = maxDistance * maxDistance;
    bool found = false;
    while ( ptr > - 1 && ptr < BVH_STACK_DEPTH ) {

        uint currNodeIndex = stack[ ptr ];
        ptr --;

        // check if we intersect the current bounds
        float boundsHitDistance = distanceSqToBVHNodeBoundsPoint( point, bvh_bvhBounds, currNodeIndex );
        if ( boundsHitDistance > closestDistanceSquared ) {

            continue;

        }

        uvec2 boundsInfo = uTexelFetch1D( bvh_bvhContents, currNodeIndex ).xy;
        bool isLeaf = bool( boundsInfo.x & 0xffff0000u );
        if ( isLeaf ) {

            uint count = boundsInfo.x & 0x0000ffffu;
            uint offset = boundsInfo.y;
            closestDistanceSquared = distanceToTriangles(
                bvh_position, bvh_index, offset, count, point, closestDistanceSquared,

                // outputs
                faceIndices, faceNormal, barycoord, side, outPoint
            );

        } else {

            uint leftIndex = currNodeIndex + 1u;
            uint splitAxis = boundsInfo.x & 0x0000ffffu;
            uint rightIndex = boundsInfo.y;
            bool leftToRight = distanceSqToBVHNodeBoundsPoint( point, bvh_bvhBounds, leftIndex ) < distanceSqToBVHNodeBoundsPoint( point, bvh_bvhBounds, rightIndex );//rayDirection[ splitAxis ] >= 0.0;
            uint c1 = leftToRight ? leftIndex : rightIndex;
            uint c2 = leftToRight ? rightIndex : leftIndex;

            // set c2 in the stack so we traverse it later. We need to keep track of a pointer in
            // the stack while we traverse. The second pointer added is the one that will be
            // traversed first
            ptr ++;
            stack[ ptr ] = c2;
            ptr ++;
            stack[ ptr ] = c1;

        }

    }

    return sqrt( closestDistanceSquared );

}
`;var er=`

#ifndef TRI_INTERSECT_EPSILON
#define TRI_INTERSECT_EPSILON 1e-5
#endif

// Raycasting
bool intersectsBounds( vec3 rayOrigin, vec3 rayDirection, vec3 boundsMin, vec3 boundsMax, out float dist ) {

    // https://www.reddit.com/r/opengl/comments/8ntzz5/fast_glsl_ray_box_intersection/
    // https://tavianator.com/2011/ray_box.html
    vec3 invDir = 1.0 / rayDirection;

    // find intersection distances for each plane
    vec3 tMinPlane = invDir * ( boundsMin - rayOrigin );
    vec3 tMaxPlane = invDir * ( boundsMax - rayOrigin );

    // get the min and max distances from each intersection
    vec3 tMinHit = min( tMaxPlane, tMinPlane );
    vec3 tMaxHit = max( tMaxPlane, tMinPlane );

    // get the furthest hit distance
    vec2 t = max( tMinHit.xx, tMinHit.yz );
    float t0 = max( t.x, t.y );

    // get the minimum hit distance
    t = min( tMaxHit.xx, tMaxHit.yz );
    float t1 = min( t.x, t.y );

    // set distance to 0.0 if the ray starts inside the box
    dist = max( t0, 0.0 );

    return t1 >= dist;

}

bool intersectsTriangle(
    vec3 rayOrigin, vec3 rayDirection, vec3 a, vec3 b, vec3 c,
    out vec3 barycoord, out vec3 norm, out float dist, out float side
) {

    // https://stackoverflow.com/questions/42740765/intersection-between-line-and-triangle-in-3d
    vec3 edge1 = b - a;
    vec3 edge2 = c - a;
    norm = cross( edge1, edge2 );

    float det = - dot( rayDirection, norm );
    float invdet = 1.0 / det;

    vec3 AO = rayOrigin - a;
    vec3 DAO = cross( AO, rayDirection );

    vec4 uvt;
    uvt.x = dot( edge2, DAO ) * invdet;
    uvt.y = - dot( edge1, DAO ) * invdet;
    uvt.z = dot( AO, norm ) * invdet;
    uvt.w = 1.0 - uvt.x - uvt.y;

    // set the hit information
    barycoord = uvt.wxy; // arranged in A, B, C order
    dist = uvt.z;
    side = sign( det );
    norm = side * normalize( norm );

    // add an epsilon to avoid misses between triangles
    uvt += vec4( TRI_INTERSECT_EPSILON );

    return dist >= 0.0 && all( greaterThanEqual( uvt, vec4( 0.0 ) ) );

}

bool intersectTriangles(
    // geometry info and triangle range
    sampler2D positionAttr, usampler2D indexAttr, uint offset, uint count,

    // ray
    vec3 rayOrigin, vec3 rayDirection,

    // outputs
    inout float minDistance, inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
    inout float side, inout float dist
) {

    bool found = false;
    vec3 localBarycoord, localNormal;
    float localDist, localSide;
    for ( uint i = offset, l = offset + count; i < l; i ++ ) {

        uvec3 indices = uTexelFetch1D( indexAttr, i ).xyz;
        vec3 a = texelFetch1D( positionAttr, indices.x ).rgb;
        vec3 b = texelFetch1D( positionAttr, indices.y ).rgb;
        vec3 c = texelFetch1D( positionAttr, indices.z ).rgb;

        if (
            intersectsTriangle( rayOrigin, rayDirection, a, b, c, localBarycoord, localNormal, localDist, localSide )
            && localDist < minDistance
        ) {

            found = true;
            minDistance = localDist;

            faceIndices = uvec4( indices.xyz, i );
            faceNormal = localNormal;

            side = localSide;
            barycoord = localBarycoord;
            dist = localDist;

        }

    }

    return found;

}

bool intersectsBVHNodeBounds( vec3 rayOrigin, vec3 rayDirection, sampler2D bvhBounds, uint currNodeIndex, out float dist ) {

    uint cni2 = currNodeIndex * 2u;
    vec3 boundsMin = texelFetch1D( bvhBounds, cni2 ).xyz;
    vec3 boundsMax = texelFetch1D( bvhBounds, cni2 + 1u ).xyz;
    return intersectsBounds( rayOrigin, rayDirection, boundsMin, boundsMax, dist );

}

// use a macro to hide the fact that we need to expand the struct into separate fields
#define	bvhIntersectFirstHit(		bvh,		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist	)	_bvhIntersectFirstHit(		bvh.position, bvh.index, bvh.bvhBounds, bvh.bvhContents,		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist	)

bool _bvhIntersectFirstHit(
    // bvh info
    sampler2D bvh_position, usampler2D bvh_index, sampler2D bvh_bvhBounds, usampler2D bvh_bvhContents,

    // ray
    vec3 rayOrigin, vec3 rayDirection,

    // output variables split into separate variables due to output precision
    inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
    inout float side, inout float dist
) {

    // stack needs to be twice as long as the deepest tree we expect because
    // we push both the left and right child onto the stack every traversal
    int ptr = 0;
    uint stack[ BVH_STACK_DEPTH ];
    stack[ 0 ] = 0u;

    float triangleDistance = INFINITY;
    bool found = false;
    while ( ptr > - 1 && ptr < BVH_STACK_DEPTH ) {

        uint currNodeIndex = stack[ ptr ];
        ptr --;

        // check if we intersect the current bounds
        float boundsHitDistance;
        if (
            ! intersectsBVHNodeBounds( rayOrigin, rayDirection, bvh_bvhBounds, currNodeIndex, boundsHitDistance )
            || boundsHitDistance > triangleDistance
        ) {

            continue;

        }

        uvec2 boundsInfo = uTexelFetch1D( bvh_bvhContents, currNodeIndex ).xy;
        bool isLeaf = bool( boundsInfo.x & 0xffff0000u );

        if ( isLeaf ) {

            uint count = boundsInfo.x & 0x0000ffffu;
            uint offset = boundsInfo.y;

            found = intersectTriangles(
                bvh_position, bvh_index, offset, count,
                rayOrigin, rayDirection, triangleDistance,
                faceIndices, faceNormal, barycoord, side, dist
            ) || found;

        } else {

            uint leftIndex = currNodeIndex + 1u;
            uint splitAxis = boundsInfo.x & 0x0000ffffu;
            uint rightIndex = boundsInfo.y;

            bool leftToRight = rayDirection[ splitAxis ] >= 0.0;
            uint c1 = leftToRight ? leftIndex : rightIndex;
            uint c2 = leftToRight ? rightIndex : leftIndex;

            // set c2 in the stack so we traverse it later. We need to keep track of a pointer in
            // the stack while we traverse. The second pointer added is the one that will be
            // traversed first
            ptr ++;
            stack[ ptr ] = c2;

            ptr ++;
            stack[ ptr ] = c1;

        }

    }

    return found;

}
`;var Io=`
struct BVH {

    usampler2D index;
    sampler2D position;

    sampler2D bvhBounds;
    usampler2D bvhContents;

};
`;var gm=`
    ${Ji}
    ${er}
`;import{BufferAttribute as Ho,BufferGeometry as ko,Mesh as xa,MeshBasicMaterial as ya}from"./three.module.js";import{BufferAttribute as sa,BufferGeometry as aa}from"./three.module.js";import{BufferAttribute as na}from"./three.module.js";function Gt(o,e,t=0){if(o.isInterleavedBufferAttribute){let i=o.itemSize;for(let n=0,s=o.count;n<s;n++){let r=n+t;e.setX(r,o.getX(n)),i>=2&&e.setY(r,o.getY(n)),i>=3&&e.setZ(r,o.getZ(n)),i>=4&&e.setW(r,o.getW(n))}}else{let i=e.array,n=i.constructor,s=i.BYTES_PER_ELEMENT*o.itemSize*t;new n(i.buffer,s,o.array.length).set(o.array)}}function be(o,e=null){let t=o.array.constructor,i=o.normalized,n=o.itemSize,s=e===null?o.count:e;return new na(new t(n*s),n,i)}function me(o,e){if(!o&&!e)return!0;if(!!o!=!!e)return!1;let t=o.count===e.count,i=o.normalized===e.normalized,n=o.array.constructor===e.array.constructor,s=o.itemSize===e.itemSize;return!(!t||!i||!n||!s)}function ca(o){let e=o[0].index!==null,t=new Set(Object.keys(o[0].attributes));if(!o[0].getAttribute("position"))throw new Error("StaticGeometryGenerator: position attribute is required.");for(let i=0;i<o.length;++i){let n=o[i],s=0;if(e!==(n.index!==null))throw new Error("StaticGeometryGenerator: All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.");for(let r in n.attributes){if(!t.has(r))throw new Error('StaticGeometryGenerator: All geometries must have compatible attributes; make sure "'+r+'" attribute exists among all geometries, or in none of them.');s++}if(s!==t.size)throw new Error("StaticGeometryGenerator: All geometries must have the same number of attributes.")}}function la(o){let e=0;for(let t=0,i=o.length;t<i;t++)e+=o[t].getIndex().count;return e}function ua(o){let e=0;for(let t=0,i=o.length;t<i;t++)e+=o[t].getAttribute("position").count;return e}function fa(o,e,t){o.index&&o.index.count!==e&&o.setIndex(null);let i=o.attributes;for(let n in i)i[n].count!==t&&o.deleteAttribute(n)}function Ro(o,e={},t=new aa){let{useGroups:i=!1,forceUpdate:n=!1,skipAssigningAttributes:s=[],overwriteIndex:r=!0}=e;ca(o);let c=o[0].index!==null,l=c?la(o):-1,m=ua(o);if(fa(t,l,m),i){let u=0;for(let a=0,h=o.length;a<h;a++){let g=o[a],T;c?T=g.getIndex().count:T=g.getAttribute("position").count,t.addGroup(u,T,a),u+=T}}if(c){let u=!1;if(t.index||(t.setIndex(new sa(new Uint32Array(l),1,!1)),u=!0),u||r){let a=0,h=0,g=t.getIndex();for(let T=0,d=o.length;T<d;T++){let y=o[T],v=y.getIndex();if(!(!n&&!u&&s[T]))for(let b=0;b<v.count;++b)g.setX(a+b,v.getX(b)+h);a+=v.count,h+=y.getAttribute("position").count}}}let f=Object.keys(o[0].attributes);for(let u=0,a=f.length;u<a;u++){let h=!1,g=f[u];if(!t.getAttribute(g)){let y=o[0].getAttribute(g);t.setAttribute(g,be(y,m)),h=!0}let T=0,d=t.getAttribute(g);for(let y=0,v=o.length;y<v;y++){let p=o[y],b=!n&&!h&&s[y],x=p.getAttribute(g);if(!b)if(g==="color"&&d.itemSize!==x.itemSize)for(let w=T,S=x.count;w<S;w++)x.setXYZW(w,d.getX(w),d.getY(w),d.getZ(w),1);else Gt(x,d,T);T+=x.count}}}import{BufferAttribute as lt}from"./three.module.js";function Po(o,e,t){let i=o.index,s=o.attributes.position.count,r=i?i.count:s,c=o.groups;c.length===0&&(c=[{count:r,start:0,materialIndex:0}]);let l=o.getAttribute("materialIndex");if(!l||l.count!==s){let f;t.length<=255?f=new Uint8Array(s):f=new Uint16Array(s),l=new lt(f,1,!1),o.deleteAttribute("materialIndex"),o.setAttribute("materialIndex",l)}let m=l.array;for(let f=0;f<c.length;f++){let u=c[f],a=u.start,h=u.count,g=Math.min(h,r-a),T=Array.isArray(e)?e[u.materialIndex]:e,d=t.indexOf(T);for(let y=0;y<g;y++){let v=a+y;i&&(v=i.getX(v)),m[v]=d}}}function Fo(o,e){if(!o.index){let t=o.attributes.position.count,i=new Array(t);for(let n=0;n<t;n++)i[n]=n;o.setIndex(i)}if(!o.attributes.normal&&e&&e.includes("normal")&&o.computeVertexNormals(),!o.attributes.uv&&e&&e.includes("uv")){let t=o.attributes.position.count;o.setAttribute("uv",new lt(new Float32Array(t*2),2,!1))}if(!o.attributes.uv2&&e&&e.includes("uv2")){let t=o.attributes.position.count;o.setAttribute("uv2",new lt(new Float32Array(t*2),2,!1))}if(!o.attributes.tangent&&e&&e.includes("tangent"))if(o.attributes.uv&&o.attributes.normal)o.computeTangents();else{let t=o.attributes.position.count;o.setAttribute("tangent",new lt(new Float32Array(t*4),4,!1))}if(!o.attributes.color&&e&&e.includes("color")){let t=o.attributes.position.count,i=new Float32Array(t*4);i.fill(1),o.setAttribute("color",new lt(i,4))}}import{BufferGeometry as va}from"./three.module.js";import{Matrix4 as ma}from"./three.module.js";function We(o){let e=0;if(o.byteLength!==0){let t=new Uint8Array(o);for(let i=0;i<o.byteLength;i++){let n=t[i];e=(e<<5)-e+n,e|=0}}return e}function Mo(o){let e=o.uuid,t=Object.values(o.attributes);o.index&&(t.push(o.index),e+=`index|${o.index.version}`);let i=Object.keys(t).sort();for(let n of i){let s=t[n];e+=`${n}_${s.version}|`}return e}function Co(o){let e=o.skeleton;return e?(e.boneTexture||e.computeBoneTexture(),`${We(e.boneTexture.image.data.buffer)}_${e.boneTexture.uuid}`):null}var qt=class{constructor(e=null){this.matrixWorld=new ma,this.geometryHash=null,this.skeletonHash=null,this.primitiveCount=-1,e!==null&&this.updateFrom(e)}updateFrom(e){let t=e.geometry,i=(t.index?t.index.count:t.attributes.position.count)/3;this.matrixWorld.copy(e.matrixWorld),this.geometryHash=Mo(t),this.primitiveCount=i,this.skeletonHash=Co(e)}didChange(e){let t=e.geometry,i=(t.index?t.index.count:t.attributes.position.count)/3;return!(this.matrixWorld.equals(e.matrixWorld)&&this.geometryHash===Mo(t)&&this.skeletonHash===Co(e)&&this.primitiveCount===i)}};import{BufferGeometry as da,Matrix3 as ha,Matrix4 as zo,Vector3 as ut,Vector4 as rr}from"./three.module.js";var Te=new ut,we=new ut,Se=new ut,Do=new rr,$t=new ut,tr=new ut,Bo=new rr,Eo=new rr,Yt=new zo,Lo=new zo;function No(o,e,t){let i=o.skeleton,n=o.geometry,s=i.bones,r=i.boneInverses;Bo.fromBufferAttribute(n.attributes.skinIndex,e),Eo.fromBufferAttribute(n.attributes.skinWeight,e),Yt.elements.fill(0);for(let c=0;c<4;c++){let l=Eo.getComponent(c);if(l!==0){let m=Bo.getComponent(c);Lo.multiplyMatrices(s[m].matrixWorld,r[m]),pa(Yt,Lo,l)}}return Yt.multiply(o.bindMatrix).premultiply(o.bindMatrixInverse),t.transformDirection(Yt),t}function ir(o,e,t,i,n){$t.set(0,0,0);for(let s=0,r=o.length;s<r;s++){let c=e[s],l=o[s];c!==0&&(tr.fromBufferAttribute(l,i),t?$t.addScaledVector(tr,c):$t.addScaledVector(tr.sub(n),c))}n.add($t)}function pa(o,e,t){let i=o.elements,n=e.elements;for(let s=0,r=n.length;s<r;s++)i[s]+=n[s]*t}function ga(o){let{index:e,attributes:t}=o;if(e)for(let i=0,n=e.count;i<n;i+=3){let s=e.getX(i),r=e.getX(i+2);e.setX(i,r),e.setX(i+2,s)}else for(let i in t){let n=t[i],s=n.itemSize;for(let r=0,c=n.count;r<c;r+=3)for(let l=0;l<s;l++){let m=n.getComponent(r,l),f=n.getComponent(r+2,l);n.setComponent(r,l,f),n.setComponent(r+2,l,m)}}return o}function Oo(o,e={},t=new da){e={applyWorldTransforms:!0,attributes:[],...e};let i=o.geometry,n=e.applyWorldTransforms,s=e.attributes.includes("normal"),r=e.attributes.includes("tangent"),c=i.attributes,l=t.attributes;for(let v in t.attributes)(!e.attributes.includes(v)||!(v in i.attributes))&&t.deleteAttribute(v);!t.index&&i.index&&(t.index=i.index.clone()),l.position||t.setAttribute("position",be(c.position)),s&&!l.normal&&c.normal&&t.setAttribute("normal",be(c.normal)),r&&!l.tangent&&c.tangent&&t.setAttribute("tangent",be(c.tangent)),me(i.index,t.index),me(c.position,l.position),s&&me(c.normal,l.normal),r&&me(c.tangent,l.tangent);let m=c.position,f=s?c.normal:null,u=r?c.tangent:null,a=i.morphAttributes.position,h=i.morphAttributes.normal,g=i.morphAttributes.tangent,T=i.morphTargetsRelative,d=o.morphTargetInfluences,y=new ha;y.getNormalMatrix(o.matrixWorld),i.index&&t.index.array.set(i.index.array);for(let v=0,p=c.position.count;v<p;v++)Te.fromBufferAttribute(m,v),f&&we.fromBufferAttribute(f,v),u&&(Do.fromBufferAttribute(u,v),Se.fromBufferAttribute(u,v)),d&&(a&&ir(a,d,T,v,Te),h&&ir(h,d,T,v,we),g&&ir(g,d,T,v,Se)),o.isSkinnedMesh&&(o.applyBoneTransform(v,Te),f&&No(o,v,we),u&&No(o,v,Se)),n&&Te.applyMatrix4(o.matrixWorld),l.position.setXYZ(v,Te.x,Te.y,Te.z),f&&(n&&we.applyNormalMatrix(y),l.normal.setXYZ(v,we.x,we.y,we.z)),u&&(n&&Se.transformDirection(o.matrixWorld),l.tangent.setXYZW(v,Se.x,Se.y,Se.z,Do.w));for(let v in e.attributes){let p=e.attributes[v];p==="position"||p==="tangent"||p==="normal"||!(p in c)||(l[p]||t.setAttribute(p,be(c[p])),me(c[p],l[p]),Gt(c[p],l[p]))}return o.matrixWorld.determinant()<0&&ga(t),t}var jt=class extends va{constructor(){super(),this.version=0,this.hash=null,this._diff=new qt}isCompatible(e,t){let i=e.geometry;for(let n=0;n<t.length;n++){let s=t[n],r=i.attributes[s],c=this.attributes[s];if(r&&!me(r,c))return!1}return!0}updateFrom(e,t){let i=this._diff;return i.didChange(e)?(Oo(e,t,this),i.updateFrom(e),this.version++,this.hash=`${this.uuid}_${this.version}`,!0):!1}};var Qt=0,or=1,nr=2;function ba(o,e){for(let t=0,i=o.length;t<i;t++)o[t].traverseVisible(s=>{s.isMesh&&e(s)})}function Ta(o){let e=[];for(let t=0,i=o.length;t<i;t++){let n=o[t];Array.isArray(n.material)?e.push(...n.material):e.push(n.material)}return e}function wa(o,e,t){if(o.length===0){e.setIndex(null);let i=e.attributes;for(let n in i)e.deleteAttribute(n);for(let n in t.attributes)e.setAttribute(t.attributes[n],new Ho(new Float32Array(0),4,!1))}else Ro(o,t,e);for(let i in e.attributes)e.attributes[i].needsUpdate=!0}var Xt=class{constructor(e){this.objects=null,this.useGroups=!0,this.applyWorldTransforms=!0,this.generateMissingAttributes=!0,this.overwriteIndex=!0,this.attributes=["position","normal","color","tangent","uv","uv2"],this._intermediateGeometry=new Map,this._geometryMergeSets=new WeakMap,this._mergeOrder=[],this._dummyMesh=null,this.setObjects(e||[])}_getDummyMesh(){if(!this._dummyMesh){let e=new ya,t=new ko;t.setAttribute("position",new Ho(new Float32Array(9),3)),this._dummyMesh=new xa(t,e)}return this._dummyMesh}_getMeshes(){let e=[];return ba(this.objects,t=>{e.push(t)}),e.sort((t,i)=>t.uuid>i.uuid?1:t.uuid<i.uuid?-1:0),e.length===0&&e.push(this._getDummyMesh()),e}_updateIntermediateGeometries(){let{_intermediateGeometry:e}=this,t=this._getMeshes(),i=new Set(e.keys()),n={attributes:this.attributes,applyWorldTransforms:this.applyWorldTransforms};for(let s=0,r=t.length;s<r;s++){let c=t[s],l=c.uuid;i.delete(l);let m=e.get(l);(!m||!m.isCompatible(c,this.attributes))&&(m&&m.dispose(),m=new jt,e.set(l,m)),m.updateFrom(c,n)&&this.generateMissingAttributes&&Fo(m,this.attributes)}i.forEach(s=>{e.delete(s)})}setObjects(e){Array.isArray(e)?this.objects=[...e]:this.objects=[e]}generate(e=new ko){let{useGroups:t,overwriteIndex:i,_intermediateGeometry:n,_geometryMergeSets:s}=this,r=this._getMeshes(),c=[],l=[],m=s.get(e)||[];this._updateIntermediateGeometries();let f=!1;r.length!==m.length&&(f=!0);for(let a=0,h=r.length;a<h;a++){let g=r[a],T=n.get(g.uuid);l.push(T);let d=m[a];!d||d.uuid!==T.uuid?(c.push(!1),f=!0):d.version!==T.version?c.push(!1):c.push(!0)}if(wa(l,e,{useGroups:t,forceUpdate:f,skipAssigningAttributes:c,overwriteIndex:i}),f&&e.dispose(),t){e.clearGroups();let a=0,h=0;for(let g=0;g<r.length;g++){let T=r[g],d=l[g],y=d.index?d.index.count:d.attributes.position.count,v=Array.isArray(T.material);if(v&&T.geometry.groups.length)for(let p of T.geometry.groups)e.addGroup(a+p.start,p.count,h+p.materialIndex);else e.addGroup(a,y,h);a+=y,h+=v?T.material.length:1}}s.set(e,l.map(a=>({version:a.version,uuid:a.uuid})));let u=Qt;return f?u=nr:c.includes(!1)&&(u=or),{changeType:u,materials:Ta(r),geometry:e}}};function _a(o){let e=new Set;for(let t=0,i=o.length;t<i;t++){let n=o[t];for(let s in n){let r=n[s];r&&r.isTexture&&e.add(r)}}return Array.from(e)}function Aa(o){let e=[],t=new Set;for(let n=0,s=o.length;n<s;n++)o[n].traverse(r=>{r.visible&&(r.isRectAreaLight||r.isSpotLight||r.isPointLight||r.isDirectionalLight)&&(e.push(r),r.iesMap&&t.add(r.iesMap))});let i=Array.from(t).sort((n,s)=>n.uuid<s.uuid?1:n.uuid>s.uuid?-1:0);return{lights:e,iesTextures:i}}var Kt=class{get initialized(){return!!this.bvh}constructor(e){this.bvhOptions={},this.attributes=["position","normal","tangent","color","uv","uv2"],this.generateBVH=!0,this.bvh=null,this.geometry=new Sa,this.staticGeometryGenerator=new Xt(e),this._bvhWorker=null,this._pendingGenerate=null,this._buildAsync=!1,this._materialUuids=null}setObjects(e){this.staticGeometryGenerator.setObjects(e)}setBVHWorker(e){this._bvhWorker=e}async generateAsync(e=null){if(!this._bvhWorker)throw new Error('PathTracingSceneGenerator: "setBVHWorker" must be called before "generateAsync" can be called.');if(this.bvh instanceof Promise)return this._pendingGenerate||(this._pendingGenerate=new Promise(async()=>(await this.bvh,this._pendingGenerate=null,this.generateAsync(e)))),this._pendingGenerate;{this._buildAsync=!0;let t=this.generate(e);return this._buildAsync=!1,t.bvh=this.bvh=await t.bvh,t}}generate(e=null){let{staticGeometryGenerator:t,geometry:i,attributes:n}=this,s=t.objects;t.attributes=n,s.forEach(a=>{a.traverse(h=>{h.isSkinnedMesh&&h.skeleton&&h.skeleton.update()})});let r=t.generate(i),c=r.materials,l=r.changeType!==Qt||this._materialUuids===null||this._materialUuids.length!==length;if(!l){for(let a=0,h=c.length;a<h;a++)if(c[a].uuid!==this._materialUuids[a]){l=!0;break}}let m=_a(c),{lights:f,iesTextures:u}=Aa(s);if(l&&(Po(i,c,c),this._materialUuids=c.map(a=>a.uuid)),this.generateBVH){if(this.bvh instanceof Promise)throw new Error("PathTracingSceneGenerator: BVH is already building asynchronously.");if(r.changeType===nr){let a={strategy:2,maxLeafTris:1,indirect:!0,onProgress:e,...this.bvhOptions};this._buildAsync?this.bvh=this._bvhWorker.generate(i,a):this.bvh=new ct(i,a)}else r.changeType===or&&this.bvh.refit()}return{bvhChanged:r.changeType!==Qt,bvh:this.bvh,needsMaterialIndexUpdate:l,lights:f,iesTextures:u,geometry:i,materials:c,textures:m,objects:s}}};import{PerspectiveCamera as nl,Scene as sl,Vector2 as Yn,Timer as al,NormalBlending as cl,NoBlending as $n,AdditiveBlending as ll}from"./three.module.js";import{RGBAFormat as gr,FloatType as vr,Color as Ec,Vector2 as Lc,WebGLRenderTarget as xr,NoBlending as Nc,NormalBlending as zc,Vector4 as yr,NearestFilter as Ye}from"./three.module.js";import{BufferGeometry as Ia,Float32BufferAttribute as Uo,OrthographicCamera as Ra,Mesh as Pa}from"./three.module.js";var Fa=new Ra(-1,1,1,-1,0,1),sr=class extends Ia{constructor(){super(),this.setAttribute("position",new Uo([-1,3,0,-1,-1,0,3,-1,0],3)),this.setAttribute("uv",new Uo([0,2,0,0,2,0],2))}},Ma=new sr,Y=class{constructor(e){this._mesh=new Pa(Ma,e)}dispose(){this._mesh.geometry.dispose()}render(e){e.render(this._mesh,Fa)}get material(){return this._mesh.material}set material(e){this._mesh.material=e}};import{NoBlending as Da}from"./three.module.js";import{ShaderMaterial as Ca}from"./three.module.js";var re=class extends Ca{set needsUpdate(e){super.needsUpdate=!0,this.dispatchEvent({type:"recompilation"})}constructor(e){super(e);for(let t in this.uniforms)Object.defineProperty(this,t,{get(){return this.uniforms[t].value},set(i){this.uniforms[t].value=i}})}setDefine(e,t=void 0){if(t==null){if(e in this.defines)return delete this.defines[e],this.needsUpdate=!0,!0}else if(this.defines[e]!==t)return this.defines[e]=t,this.needsUpdate=!0,!0;return!1}};var Zt=class extends re{constructor(e){super({blending:Da,uniforms:{target1:{value:null},target2:{value:null},opacity:{value:1}},vertexShader:`

                varying vec2 vUv;

                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }`,fragmentShader:`

                uniform float opacity;

                uniform sampler2D target1;
                uniform sampler2D target2;

                varying vec2 vUv;

                void main() {

                    vec4 color1 = texture2D( target1, vUv );
                    vec4 color2 = texture2D( target2, vUv );

                    float invOpacity = 1.0 - opacity;
                    float totalAlpha = color1.a * invOpacity + color2.a * opacity;

                    if ( color1.a != 0.0 || color2.a != 0.0 ) {

                        gl_FragColor.rgb = color1.rgb * ( invOpacity * color1.a / totalAlpha ) + color2.rgb * ( opacity * color2.a / totalAlpha );
                        gl_FragColor.a = totalAlpha;

                    } else {

                        gl_FragColor = vec4( 0.0 );

                    }

                }`}),this.setValues(e)}};import{FloatType as Ba,NearestFilter as Go,NoBlending as Ea,RGBAFormat as La,Vector2 as Na,WebGLRenderTarget as za}from"./three.module.js";function Jt(o=1){let e="uint";return o>1&&(e="uvec"+o),`
        ${e} sobolReverseBits( ${e} x ) {

            x = ( ( ( x & 0xaaaaaaaau ) >> 1 ) | ( ( x & 0x55555555u ) << 1 ) );
            x = ( ( ( x & 0xccccccccu ) >> 2 ) | ( ( x & 0x33333333u ) << 2 ) );
            x = ( ( ( x & 0xf0f0f0f0u ) >> 4 ) | ( ( x & 0x0f0f0f0fu ) << 4 ) );
            x = ( ( ( x & 0xff00ff00u ) >> 8 ) | ( ( x & 0x00ff00ffu ) << 8 ) );
            return ( ( x >> 16 ) | ( x << 16 ) );

        }

        ${e} sobolHashCombine( uint seed, ${e} v ) {

            return seed ^ ( v + ${e}( ( seed << 6 ) + ( seed >> 2 ) ) );

        }

        ${e} sobolLaineKarrasPermutation( ${e} x, ${e} seed ) {

            x += seed;
            x ^= x * 0x6c50b47cu;
            x ^= x * 0xb82f1e52u;
            x ^= x * 0xc7afe638u;
            x ^= x * 0x8d22f6e6u;
            return x;

        }

        ${e} nestedUniformScrambleBase2( ${e} x, ${e} seed ) {

            x = sobolLaineKarrasPermutation( x, seed );
            x = sobolReverseBits( x );
            return x;

        }
    `}function ei(o=1){let e="uint",t="float",i="",n=".r",s="1u";return o>1&&(e="uvec"+o,t="vec"+o,i=o+"",o===2?(n=".rg",s="uvec2( 1u, 2u )"):o===3?(n=".rgb",s="uvec3( 1u, 2u, 3u )"):(n="",s="uvec4( 1u, 2u, 3u, 4u )")),`

        ${t} sobol${i}( int effect ) {

            uint seed = sobolGetSeed( sobolBounceIndex, uint( effect ) );
            uint index = sobolPathIndex;

            uint shuffle_seed = sobolHashCombine( seed, 0u );
            uint shuffled_index = nestedUniformScrambleBase2( sobolReverseBits( index ), shuffle_seed );
            ${t} sobol_pt = sobolGetTexturePoint( shuffled_index )${n};
            ${e} result = ${e}( sobol_pt * 16777216.0 );

            ${e} seed2 = sobolHashCombine( seed, ${s} );
            result = nestedUniformScrambleBase2( result, seed2 );

            return SOBOL_FACTOR * ${t}( result >> 8 );

        }
    `}var ti=`

    // Utils
    const float SOBOL_FACTOR = 1.0 / 16777216.0;
    const uint SOBOL_MAX_POINTS = 256u * 256u;

    ${Jt(1)}
    ${Jt(2)}
    ${Jt(3)}
    ${Jt(4)}

    uint sobolHash( uint x ) {

        // finalizer from murmurhash3
        x ^= x >> 16;
        x *= 0x85ebca6bu;
        x ^= x >> 13;
        x *= 0xc2b2ae35u;
        x ^= x >> 16;
        return x;

    }

`,Vo=`

    const uint SOBOL_DIRECTIONS_1[ 32 ] = uint[ 32 ](
        0x80000000u, 0xc0000000u, 0xa0000000u, 0xf0000000u,
        0x88000000u, 0xcc000000u, 0xaa000000u, 0xff000000u,
        0x80800000u, 0xc0c00000u, 0xa0a00000u, 0xf0f00000u,
        0x88880000u, 0xcccc0000u, 0xaaaa0000u, 0xffff0000u,
        0x80008000u, 0xc000c000u, 0xa000a000u, 0xf000f000u,
        0x88008800u, 0xcc00cc00u, 0xaa00aa00u, 0xff00ff00u,
        0x80808080u, 0xc0c0c0c0u, 0xa0a0a0a0u, 0xf0f0f0f0u,
        0x88888888u, 0xccccccccu, 0xaaaaaaaau, 0xffffffffu
    );

    const uint SOBOL_DIRECTIONS_2[ 32 ] = uint[ 32 ](
        0x80000000u, 0xc0000000u, 0x60000000u, 0x90000000u,
        0xe8000000u, 0x5c000000u, 0x8e000000u, 0xc5000000u,
        0x68800000u, 0x9cc00000u, 0xee600000u, 0x55900000u,
        0x80680000u, 0xc09c0000u, 0x60ee0000u, 0x90550000u,
        0xe8808000u, 0x5cc0c000u, 0x8e606000u, 0xc5909000u,
        0x6868e800u, 0x9c9c5c00u, 0xeeee8e00u, 0x5555c500u,
        0x8000e880u, 0xc0005cc0u, 0x60008e60u, 0x9000c590u,
        0xe8006868u, 0x5c009c9cu, 0x8e00eeeeu, 0xc5005555u
    );

    const uint SOBOL_DIRECTIONS_3[ 32 ] = uint[ 32 ](
        0x80000000u, 0xc0000000u, 0x20000000u, 0x50000000u,
        0xf8000000u, 0x74000000u, 0xa2000000u, 0x93000000u,
        0xd8800000u, 0x25400000u, 0x59e00000u, 0xe6d00000u,
        0x78080000u, 0xb40c0000u, 0x82020000u, 0xc3050000u,
        0x208f8000u, 0x51474000u, 0xfbea2000u, 0x75d93000u,
        0xa0858800u, 0x914e5400u, 0xdbe79e00u, 0x25db6d00u,
        0x58800080u, 0xe54000c0u, 0x79e00020u, 0xb6d00050u,
        0x800800f8u, 0xc00c0074u, 0x200200a2u, 0x50050093u
    );

    const uint SOBOL_DIRECTIONS_4[ 32 ] = uint[ 32 ](
        0x80000000u, 0x40000000u, 0x20000000u, 0xb0000000u,
        0xf8000000u, 0xdc000000u, 0x7a000000u, 0x9d000000u,
        0x5a800000u, 0x2fc00000u, 0xa1600000u, 0xf0b00000u,
        0xda880000u, 0x6fc40000u, 0x81620000u, 0x40bb0000u,
        0x22878000u, 0xb3c9c000u, 0xfb65a000u, 0xddb2d000u,
        0x78022800u, 0x9c0b3c00u, 0x5a0fb600u, 0x2d0ddb00u,
        0xa2878080u, 0xf3c9c040u, 0xdb65a020u, 0x6db2d0b0u,
        0x800228f8u, 0x400b3cdcu, 0x200fb67au, 0xb00ddb9du
    );

    uint getMaskedSobol( uint index, uint directions[ 32 ] ) {

        uint X = 0u;
        for ( int bit = 0; bit < 32; bit ++ ) {

            uint mask = ( index >> bit ) & 1u;
            X ^= mask * directions[ bit ];

        }
        return X;

    }

    vec4 generateSobolPoint( uint index ) {

        if ( index >= SOBOL_MAX_POINTS ) {

            return vec4( 0.0 );

        }

        // NOTE: this sobol "direction" is also available but we can't write out 5 components
        // uint x = index & 0x00ffffffu;
        uint x = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_1 ) ) & 0x00ffffffu;
        uint y = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_2 ) ) & 0x00ffffffu;
        uint z = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_3 ) ) & 0x00ffffffu;
        uint w = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_4 ) ) & 0x00ffffffu;

        return vec4( x, y, z, w ) * SOBOL_FACTOR;

    }

`,Wo=`

    // Seeds
    uniform sampler2D sobolTexture;
    uint sobolPixelIndex = 0u;
    uint sobolPathIndex = 0u;
    uint sobolBounceIndex = 0u;

    uint sobolGetSeed( uint bounce, uint effect ) {

        return sobolHash(
            sobolHashCombine(
                sobolHashCombine(
                    sobolHash( bounce ),
                    sobolPixelIndex
                ),
                effect
            )
        );

    }

    vec4 sobolGetTexturePoint( uint index ) {

        if ( index >= SOBOL_MAX_POINTS ) {

            index = index % SOBOL_MAX_POINTS;

        }

        uvec2 dim = uvec2( textureSize( sobolTexture, 0 ).xy );
        uint y = index / dim.x;
        uint x = index - y * dim.x;
        vec2 uv = vec2( x, y ) / vec2( dim );
        return texture( sobolTexture, uv );

    }

    ${ei(1)}
    ${ei(2)}
    ${ei(3)}
    ${ei(4)}

`;var ar=class extends re{constructor(){super({blending:Ea,uniforms:{resolution:{value:new Na}},vertexShader:`

                varying vec2 vUv;
                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }
            `,fragmentShader:`

                ${ti}
                ${Vo}

                varying vec2 vUv;
                uniform vec2 resolution;
                void main() {

                    uint index = uint( gl_FragCoord.y ) * uint( resolution.x ) + uint( gl_FragCoord.x );
                    gl_FragColor = generateSobolPoint( index );

                }
            `})}},ii=class{generate(e,t=256){let i=new za(t,t,{type:Ba,format:La,minFilter:Go,magFilter:Go,generateMipmaps:!1}),n=e.getRenderTarget();e.setRenderTarget(i);let s=new Y(new ar);return s.material.resolution.set(t,t),s.render(e),e.setRenderTarget(n),s.dispose(),i}};import{ClampToEdgeWrapping as On,HalfFloatType as Dc,Matrix4 as xi,Vector2 as Bc}from"./three.module.js";import{PerspectiveCamera as Oa}from"./three.module.js";var ft=class extends Oa{set bokehSize(e){this.fStop=this.getFocalLength()/e}get bokehSize(){return this.getFocalLength()/this.fStop}constructor(...e){super(...e),this.fStop=1.4,this.apertureBlades=0,this.apertureRotation=0,this.focusDistance=25,this.anamorphicRatio=1}copy(e,t){return super.copy(e,t),this.fStop=e.fStop,this.apertureBlades=e.apertureBlades,this.apertureRotation=e.apertureRotation,this.focusDistance=e.focusDistance,this.anamorphicRatio=e.anamorphicRatio,this}};var ri=class{constructor(){this.bokehSize=0,this.apertureBlades=0,this.apertureRotation=0,this.focusDistance=10,this.anamorphicRatio=1}updateFrom(e){e instanceof ft?(this.bokehSize=e.bokehSize,this.apertureBlades=e.apertureBlades,this.apertureRotation=e.apertureRotation,this.focusDistance=e.focusDistance,this.anamorphicRatio=e.anamorphicRatio):(this.bokehSize=0,this.apertureRotation=0,this.apertureBlades=0,this.focusDistance=10,this.anamorphicRatio=1)}};import{DataTexture as cr,RedFormat as qo,LinearFilter as Ge,DataUtils as _e,HalfFloatType as de,TextureSource as Ha,RepeatWrapping as lr,RGBAFormat as Ua,FloatType as Va,ClampToEdgeWrapping as Wa}from"./three.module.js";import{DataUtils as ka}from"./three.module.js";function oi(o){let e=new Uint16Array(o.length);for(let t=0,i=o.length;t<i;++t)e[t]=ka.toHalfFloat(o[t]);return e}function $o(o,e,t=0,i=o.length){let n=t,s=t+i-1;for(;n<s;){let r=n+s>>1;o[r]<e?n=r+1:s=r}return n-t}function Ga(o,e,t){return .2126*o+.7152*e+.0722*t}function qa(o,e=de){let t=o.clone();t.source=new Ha({...t.image});let{width:i,height:n,data:s}=t.image,r=s;if(t.type!==e){e===de?r=new Uint16Array(s.length):r=new Float32Array(s.length);let c;s instanceof Int8Array||s instanceof Int16Array||s instanceof Int32Array?c=2**(8*s.BYTES_PER_ELEMENT-1)-1:c=2**(8*s.BYTES_PER_ELEMENT)-1;for(let l=0,m=s.length;l<m;l++){let f=s[l];t.type===de&&(f=_e.fromHalfFloat(s[l])),t.type!==Va&&t.type!==de&&(f/=c),e===de&&(r[l]=_e.toHalfFloat(f))}t.image.data=r,t.type=e}if(t.flipY){let c=r;r=r.slice();for(let l=0;l<n;l++)for(let m=0;m<i;m++){let f=n-l-1,u=4*(l*i+m),a=4*(f*i+m);r[a+0]=c[u+0],r[a+1]=c[u+1],r[a+2]=c[u+2],r[a+3]=c[u+3]}t.flipY=!1,t.image.data=r}return t}var ni=class{constructor(){let e=new cr(oi(new Float32Array([0,0,0,0])),1,1);e.type=de,e.format=Ua,e.minFilter=Ge,e.magFilter=Ge,e.wrapS=lr,e.wrapT=lr,e.generateMipmaps=!1,e.needsUpdate=!0;let t=new cr(oi(new Float32Array([0,1])),1,2);t.type=de,t.format=qo,t.minFilter=Ge,t.magFilter=Ge,t.generateMipmaps=!1,t.needsUpdate=!0;let i=new cr(oi(new Float32Array([0,0,1,1])),2,2);i.type=de,i.format=qo,i.minFilter=Ge,i.magFilter=Ge,i.generateMipmaps=!1,i.needsUpdate=!0,this.map=e,this.marginalWeights=t,this.conditionalWeights=i,this.totalSum=0}dispose(){this.marginalWeights.dispose(),this.conditionalWeights.dispose(),this.map.dispose()}updateFrom(e){let t=qa(e);t.wrapS=lr,t.wrapT=Wa;let{width:i,height:n,data:s}=t.image,r=new Float32Array(i*n),c=new Float32Array(i*n),l=new Float32Array(n),m=new Float32Array(n),f=0,u=0;for(let d=0;d<n;d++){let y=0;for(let v=0;v<i;v++){let p=d*i+v,b=_e.fromHalfFloat(s[4*p+0]),x=_e.fromHalfFloat(s[4*p+1]),w=_e.fromHalfFloat(s[4*p+2]),S=Ga(b,x,w);y+=S,f+=S,r[p]=S,c[p]=y}if(y!==0)for(let v=d*i,p=d*i+i;v<p;v++)r[v]/=y,c[v]/=y;u+=y,l[d]=y,m[d]=u}if(u!==0)for(let d=0,y=l.length;d<y;d++)l[d]/=u,m[d]/=u;let a=new Uint16Array(n),h=new Uint16Array(i*n);for(let d=0;d<n;d++){let y=(d+1)/n,v=$o(m,y);a[d]=_e.toHalfFloat((v+.5)/n)}for(let d=0;d<n;d++)for(let y=0;y<i;y++){let v=d*i+y,p=(y+1)/i,b=$o(c,p,d*i,i);h[v]=_e.toHalfFloat((b+.5)/i)}this.dispose();let{marginalWeights:g,conditionalWeights:T}=this;g.image={width:n,height:1,data:a},g.needsUpdate=!0,T.image={width:i,height:n,data:h},T.needsUpdate=!0,this.totalSum=f,this.map=t}};import{DataTexture as $a,RGBAFormat as Ya,ClampToEdgeWrapping as Yo,FloatType as ja,Vector3 as mt,Quaternion as Xa,Matrix4 as Qa,NearestFilter as jo}from"./three.module.js";var ur=6,Ka=0,Za=1,Ja=2,ec=3,tc=4,te=new mt,j=new mt,Xo=new Qa,qe=new Xa,Qo=new mt,$e=new mt,ic=new mt(0,1,0),si=class{constructor(){let e=new $a(new Float32Array(4),1,1);e.format=Ya,e.type=ja,e.wrapS=Yo,e.wrapT=Yo,e.generateMipmaps=!1,e.minFilter=jo,e.magFilter=jo,this.tex=e,this.count=0}updateFrom(e,t=[]){let i=this.tex,n=Math.max(e.length*ur,1),s=Math.ceil(Math.sqrt(n));i.image.width!==s&&(i.dispose(),i.image.data=new Float32Array(s*s*4),i.image.width=s,i.image.height=s);let r=i.image.data;for(let l=0,m=e.length;l<m;l++){let f=e[l],u=l*ur*4,a=0;for(let g=0;g<ur*4;g++)r[u+g]=0;f.getWorldPosition(j),r[u+a++]=j.x,r[u+a++]=j.y,r[u+a++]=j.z;let h=Ka;if(f.isRectAreaLight&&f.isCircular?h=Za:f.isSpotLight?h=Ja:f.isDirectionalLight?h=ec:f.isPointLight&&(h=tc),r[u+a++]=h,r[u+a++]=f.color.r,r[u+a++]=f.color.g,r[u+a++]=f.color.b,r[u+a++]=f.intensity,f.getWorldQuaternion(qe),f.isRectAreaLight)te.set(f.width,0,0).applyQuaternion(qe),r[u+a++]=te.x,r[u+a++]=te.y,r[u+a++]=te.z,a++,j.set(0,f.height,0).applyQuaternion(qe),r[u+a++]=j.x,r[u+a++]=j.y,r[u+a++]=j.z,r[u+a++]=te.cross(j).length()*(f.isCircular?Math.PI/4:1);else if(f.isSpotLight){let g=f.radius||0;Qo.setFromMatrixPosition(f.matrixWorld),$e.setFromMatrixPosition(f.target.matrixWorld),Xo.lookAt(Qo,$e,ic),qe.setFromRotationMatrix(Xo),te.set(1,0,0).applyQuaternion(qe),r[u+a++]=te.x,r[u+a++]=te.y,r[u+a++]=te.z,a++,j.set(0,1,0).applyQuaternion(qe),r[u+a++]=j.x,r[u+a++]=j.y,r[u+a++]=j.z,r[u+a++]=Math.PI*g*g,r[u+a++]=g,r[u+a++]=f.decay,r[u+a++]=f.distance,r[u+a++]=Math.cos(f.angle),r[u+a++]=Math.cos(f.angle*(1-f.penumbra)),r[u+a++]=f.iesMap?t.indexOf(f.iesMap):-1}else if(f.isPointLight){let g=te.setFromMatrixPosition(f.matrixWorld);r[u+a++]=g.x,r[u+a++]=g.y,r[u+a++]=g.z,a++,a+=4,a+=1,r[u+a++]=f.decay,r[u+a++]=f.distance}else if(f.isDirectionalLight){let g=te.setFromMatrixPosition(f.matrixWorld),T=j.setFromMatrixPosition(f.target.matrixWorld);$e.subVectors(g,T).normalize(),r[u+a++]=$e.x,r[u+a++]=$e.y,r[u+a++]=$e.z}}this.count=e.length;let c=We(r.buffer);return this.hash!==c?(this.hash=c,i.needsUpdate=!0,!0):!1}};import{DataArrayTexture as rc,FloatType as oc,RGBAFormat as nc}from"./three.module.js";function Ko(o,e,t,i,n){if(e>i)throw new Error;let s=o.length/e,r=o.constructor.BYTES_PER_ELEMENT*8,c=1;switch(o.constructor){case Uint8Array:case Uint16Array:case Uint32Array:c=2**r-1;break;case Int8Array:case Int16Array:case Int32Array:c=2**(r-1)-1;break}for(let l=0;l<s;l++){let m=4*l,f=e*l;for(let u=0;u<i;u++)t[n+m+u]=e>=u+1?o[f+u]/c:0}}var ai=class extends rc{constructor(){super(),this._textures=[],this.type=oc,this.format=nc,this.internalFormat="RGBA32F"}updateAttribute(e,t){let i=this._textures[e];i.updateFrom(t);let n=i.image,s=this.image;if(n.width!==s.width||n.height!==s.height)throw new Error("FloatAttributeTextureArray: Attribute must be the same dimensions when updating single layer.");let{width:r,height:c,data:l}=s,f=r*c*4*e,u=t.itemSize;u===3&&(u=4),Ko(i.image.data,u,l,4,f),this.dispose(),this.needsUpdate=!0}setAttributes(e){let t=e[0].count,i=e.length;for(let u=0,a=i;u<a;u++)if(e[u].count!==t)throw new Error("FloatAttributeTextureArray: All attributes must have the same item count.");let n=this._textures;for(;n.length<i;){let u=new Ve;n.push(u)}for(;n.length>i;)n.pop();for(let u=0,a=i;u<a;u++)n[u].updateFrom(e[u]);let r=n[0].image,c=this.image;(r.width!==c.width||r.height!==c.height||r.depth!==i)&&(c.width=r.width,c.height=r.height,c.depth=i,c.data=new Float32Array(c.width*c.height*c.depth*4));let{data:l,width:m,height:f}=c;for(let u=0,a=i;u<a;u++){let h=n[u],T=m*f*4*u,d=e[u].itemSize;d===3&&(d=4),Ko(h.image.data,d,l,4,T)}this.dispose(),this.needsUpdate=!0}};var ci=class extends ai{updateNormalAttribute(e){this.updateAttribute(0,e)}updateTangentAttribute(e){this.updateAttribute(1,e)}updateUvAttribute(e){this.updateAttribute(2,e)}updateColorAttribute(e){this.updateAttribute(3,e)}updateFrom(e,t,i,n){this.setAttributes([e,t,i,n])}};import{DataTexture as ac,RGBAFormat as cc,ClampToEdgeWrapping as tn,FloatType as lc,FrontSide as uc,BackSide as fc,DoubleSide as mc,NearestFilter as rn}from"./three.module.js";function fr(o,e){return o.uuid<e.uuid?1:o.uuid>e.uuid?-1:0}function li(o){return`${o.source.uuid}:${o.colorSpace}`}function sc(o){let e=new Set,t=[];for(let i=0,n=o.length;i<n;i++){let s=o[i],r=li(s);e.has(r)||(e.add(r),t.push(s))}return t}function Zo(o){let e=o.map(i=>i.iesMap||null).filter(i=>i),t=new Set(e);return Array.from(t).sort(fr)}function Jo(o){let e=new Set;for(let i=0,n=o.length;i<n;i++){let s=o[i];for(let r in s){let c=s[r];c&&c.isTexture&&e.add(c)}}let t=Array.from(e);return sc(t).sort(fr)}function en(o){let e=[];return o.traverse(t=>{t.visible&&(t.isRectAreaLight||t.isSpotLight||t.isPointLight||t.isDirectionalLight)&&e.push(t)}),e.sort(fr)}var fi=47,on=fi*4,mr=class{constructor(){this._features={}}isUsed(e){return e in this._features}setUsed(e,t=!0){t===!1?delete this._features[e]:this._features[e]=!0}reset(){this._features={}}},ui=class extends ac{constructor(){super(new Float32Array(4),1,1),this.format=cc,this.type=lc,this.wrapS=tn,this.wrapT=tn,this.minFilter=rn,this.magFilter=rn,this.generateMipmaps=!1,this.features=new mr}updateFrom(e,t){function i(g,T,d=-1){if(T in g&&g[T]){let y=li(g[T]);return u[y]}else return d}function n(g,T,d){return T in g?g[T]:d}function s(g,T,d,y){let v=g[T]&&g[T].isTexture?g[T]:null;if(v){v.matrixAutoUpdate&&v.updateMatrix();let p=v.matrix.elements,b=0;d[y+b++]=p[0],d[y+b++]=p[3],d[y+b++]=p[6],b++,d[y+b++]=p[1],d[y+b++]=p[4],d[y+b++]=p[7],b++}return 8}let r=0,c=e.length*fi,l=Math.ceil(Math.sqrt(c))||1,{image:m,features:f}=this,u={};for(let g=0,T=t.length;g<T;g++)u[li(t[g])]=g;m.width!==l&&(this.dispose(),m.data=new Float32Array(l*l*4),m.width=l,m.height=l);let a=m.data;f.reset();for(let g=0,T=e.length;g<T;g++){let d=e[g];if(d.isFogVolumeMaterial){f.setUsed("FOG");for(let v=0;v<on;v++)a[r+v]=0;a[r+0+0]=d.color.r,a[r+0+1]=d.color.g,a[r+0+2]=d.color.b,a[r+8+3]=n(d,"emissiveIntensity",0),a[r+12+0]=d.emissive.r,a[r+12+1]=d.emissive.g,a[r+12+2]=d.emissive.b,a[r+52+1]=d.density,a[r+52+3]=0,a[r+56+2]=4,r+=on;continue}a[r++]=d.color.r,a[r++]=d.color.g,a[r++]=d.color.b,a[r++]=i(d,"map"),a[r++]=n(d,"metalness",0),a[r++]=i(d,"metalnessMap"),a[r++]=n(d,"roughness",0),a[r++]=i(d,"roughnessMap"),a[r++]=n(d,"ior",1.5),a[r++]=n(d,"transmission",0),a[r++]=i(d,"transmissionMap"),a[r++]=n(d,"emissiveIntensity",0),"emissive"in d?(a[r++]=d.emissive.r,a[r++]=d.emissive.g,a[r++]=d.emissive.b):(a[r++]=0,a[r++]=0,a[r++]=0),a[r++]=i(d,"emissiveMap"),a[r++]=i(d,"normalMap"),"normalScale"in d?(a[r++]=d.normalScale.x,a[r++]=d.normalScale.y):(a[r++]=1,a[r++]=1),a[r++]=n(d,"clearcoat",0),a[r++]=i(d,"clearcoatMap"),a[r++]=n(d,"clearcoatRoughness",0),a[r++]=i(d,"clearcoatRoughnessMap"),a[r++]=i(d,"clearcoatNormalMap"),"clearcoatNormalScale"in d?(a[r++]=d.clearcoatNormalScale.x,a[r++]=d.clearcoatNormalScale.y):(a[r++]=1,a[r++]=1),r++,a[r++]=n(d,"sheen",0),"sheenColor"in d?(a[r++]=d.sheenColor.r,a[r++]=d.sheenColor.g,a[r++]=d.sheenColor.b):(a[r++]=0,a[r++]=0,a[r++]=0),a[r++]=i(d,"sheenColorMap"),a[r++]=n(d,"sheenRoughness",0),a[r++]=i(d,"sheenRoughnessMap"),a[r++]=i(d,"iridescenceMap"),a[r++]=i(d,"iridescenceThicknessMap"),a[r++]=n(d,"iridescence",0),a[r++]=n(d,"iridescenceIOR",1.3),a[r++]=n(d,"iridescenceThicknessMinimum",100),a[r++]=n(d,"iridescenceThicknessMaximum",400),"specularColor"in d?(a[r++]=d.specularColor.r,a[r++]=d.specularColor.g,a[r++]=d.specularColor.b):(a[r++]=1,a[r++]=1,a[r++]=1),a[r++]=i(d,"specularColorMap"),a[r++]=n(d,"specularIntensity",1),a[r++]=i(d,"specularIntensityMap");let y=n(d,"thickness",0)===0&&n(d,"attenuationDistance",1/0)===1/0;if(a[r++]=Number(y),r++,"attenuationColor"in d?(a[r++]=d.attenuationColor.r,a[r++]=d.attenuationColor.g,a[r++]=d.attenuationColor.b):(a[r++]=1,a[r++]=1,a[r++]=1),a[r++]=n(d,"attenuationDistance",1/0),a[r++]=i(d,"alphaMap"),a[r++]=d.opacity,a[r++]=d.alphaTest,!y&&d.transmission>0)a[r++]=0;else switch(d.side){case uc:a[r++]=1;break;case fc:a[r++]=-1;break;case mc:a[r++]=0;break}a[r++]=Number(n(d,"matte",!1)),a[r++]=Number(n(d,"castShadow",!0)),a[r++]=Number(d.vertexColors)|Number(d.flatShading)<<1,a[r++]=Number(d.transparent),r+=s(d,"map",a,r),r+=s(d,"metalnessMap",a,r),r+=s(d,"roughnessMap",a,r),r+=s(d,"transmissionMap",a,r),r+=s(d,"emissiveMap",a,r),r+=s(d,"normalMap",a,r),r+=s(d,"clearcoatMap",a,r),r+=s(d,"clearcoatNormalMap",a,r),r+=s(d,"clearcoatRoughnessMap",a,r),r+=s(d,"sheenColorMap",a,r),r+=s(d,"sheenRoughnessMap",a,r),r+=s(d,"iridescenceMap",a,r),r+=s(d,"iridescenceThicknessMap",a,r),r+=s(d,"specularColorMap",a,r),r+=s(d,"specularIntensityMap",a,r),r+=s(d,"alphaMap",a,r)}let h=We(a.buffer);return this.hash!==h?(this.hash=h,this.needsUpdate=!0,!0):!1}};import{WebGLArrayRenderTarget as dc,RGBAFormat as hc,UnsignedByteType as pc,Color as gc,RepeatWrapping as nn,LinearFilter as sn,NoToneMapping as vc,ShaderMaterial as xc}from"./three.module.js";var an=new gc;function yc(o){return o?`${o.uuid}:${o.version}`:null}function bc(o,e){for(let t in e)t in o&&(o[t]=e[t])}var dt=class extends dc{constructor(e,t,i){let n={format:hc,type:pc,minFilter:sn,magFilter:sn,wrapS:nn,wrapT:nn,generateMipmaps:!1,...i};super(e,t,1,n),bc(this.texture,n),this.texture.setTextures=(...r)=>{this.setTextures(...r)},this.hashes=[null];let s=new Y(new dr);this.fsQuad=s}setTextures(e,t,i=this.width,n=this.height){let s=e.getRenderTarget(),r=e.toneMapping,c=e.getClearAlpha();e.getClearColor(an);let l=t.length||1;(i!==this.width||n!==this.height||this.depth!==l)&&(this.setSize(i,n,l),this.hashes=new Array(l).fill(null)),e.setClearColor(0,0),e.toneMapping=vc;let m=this.fsQuad,f=this.hashes,u=!1;for(let a=0,h=l;a<h;a++){let g=t[a],T=yc(g);g&&(f[a]!==T||g.isWebGLRenderTarget)&&(g.matrixAutoUpdate=!1,g.matrix.identity(),m.material.map=g,e.setRenderTarget(this,a),m.render(e),g.updateMatrix(),g.matrixAutoUpdate=!0,f[a]=T,u=!0)}return m.material.map=null,e.setClearColor(an,c),e.setRenderTarget(s),e.toneMapping=r,u}dispose(){super.dispose(),this.fsQuad.dispose()}},dr=class extends xc{get map(){return this.uniforms.map.value}set map(e){this.uniforms.map.value=e}constructor(){super({uniforms:{map:{value:null}},vertexShader:`
                varying vec2 vUv;
                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }
            `,fragmentShader:`
                uniform sampler2D map;
                varying vec2 vUv;
                void main() {

                    gl_FragColor = texture2D( map, vUv );

                }
            `})}};import{DataTexture as wc,FloatType as Sc,NearestFilter as cn,RGBAFormat as _c}from"./three.module.js";function Tc(o,e=Math.random()){for(let t=o.length-1;t>0;t--){let i=Math.floor(e()*(t+1)),n=o[t];o[t]=o[i],o[i]=n}return o}var mi=class{constructor(e,t,i=Math.random){let n=e**t,s=new Uint16Array(n),r=n;for(let c=0;c<n;c++)s[c]=c;this.samples=new Float32Array(t),this.strataCount=e,this.reset=function(){for(let c=0;c<n;c++)s[c]=c;r=0},this.reshuffle=function(){r=0},this.next=function(){let{samples:c}=this;r>=s.length&&(Tc(s,i),this.reshuffle());let l=s[r++];for(let m=0;m<t;m++)c[m]=(l%e+i())/e,l=Math.floor(l/e);return c}}};var di=class{constructor(e,t,i=Math.random){let n=0;for(let l of t)n+=l;let s=new Float32Array(n),r=[],c=0;for(let l of t){let m=new mi(e,l,i);m.samples=new Float32Array(s.buffer,c,m.samples.length),c+=m.samples.length*4,r.push(m)}this.samples=s,this.strataCount=e,this.next=function(){for(let l of r)l.next();return s},this.reshuffle=function(){for(let l of r)l.reshuffle()},this.reset=function(){for(let l of r)l.reset()}}};var hr=class{constructor(e=0){this.m=2147483648,this.a=1103515245,this.c=12345,this.seed=e}nextInt(){return this.seed=(this.a*this.seed+this.c)%this.m,this.seed}nextFloat(){return this.nextInt()/(this.m-1)}},hi=class extends wc{constructor(e=1,t=1,i=8){super(new Float32Array(1),1,1,_c,Sc),this.minFilter=cn,this.magFilter=cn,this.strata=i,this.sampler=null,this.generator=new hr,this.stableNoise=!1,this.random=()=>this.stableNoise?this.generator.nextFloat():Math.random(),this.init(e,t,i)}init(e=this.image.height,t=this.image.width,i=this.strata){let{image:n}=this;if(n.width===t&&n.height===e&&this.sampler!==null)return;let s=new Array(e*t).fill(4),r=new di(i,s,this.random);n.width=t,n.height=e,n.data=r.samples,this.sampler=r,this.dispose(),this.next()}next(){this.sampler.next(),this.needsUpdate=!0}reset(){this.sampler.reset(),this.generator.seed=0}};import{DataTexture as Ac,FloatType as Ic,NearestFilter as fn,RGBAFormat as mn,RGFormat as Rc,RedFormat as Pc}from"./three.module.js";function ln(o,e=Math.random){for(let t=o.length-1;t>0;t--){let i=~~((e()-1e-6)*t),n=o[t];o[t]=o[i],o[i]=n}}function un(o,e){o.fill(0);for(let t=0;t<e;t++)o[t]=1}var ht=class{constructor(e){this.count=0,this.size=-1,this.sigma=-1,this.radius=-1,this.lookupTable=null,this.score=null,this.binaryPattern=null,this.resize(e),this.setSigma(1.5)}findVoid(){let{score:e,binaryPattern:t}=this,i=1/0,n=-1;for(let s=0,r=t.length;s<r;s++){if(t[s]!==0)continue;let c=e[s];c<i&&(i=c,n=s)}return n}findCluster(){let{score:e,binaryPattern:t}=this,i=-1/0,n=-1;for(let s=0,r=t.length;s<r;s++){if(t[s]!==1)continue;let c=e[s];c>i&&(i=c,n=s)}return n}setSigma(e){if(e===this.sigma)return;let t=~~(Math.sqrt(20*e**2)+1),i=2*t+1,n=new Float32Array(i*i),s=e*e;for(let r=-t;r<=t;r++)for(let c=-t;c<=t;c++){let l=(t+c)*i+r+t,m=r*r+c*c;n[l]=Math.E**(-m/(2*s))}this.lookupTable=n,this.sigma=e,this.radius=t}resize(e){this.size!==e&&(this.size=e,this.score=new Float32Array(e*e),this.binaryPattern=new Uint8Array(e*e))}invert(){let{binaryPattern:e,score:t,size:i}=this;t.fill(0);for(let n=0,s=e.length;n<s;n++)if(e[n]===0){let r=~~(n/i),c=n-r*i;this.updateScore(c,r,1),e[n]=1}else e[n]=0}updateScore(e,t,i){let{size:n,score:s,lookupTable:r}=this,c=this.radius,l=2*c+1;for(let m=-c;m<=c;m++)for(let f=-c;f<=c;f++){let u=(c+f)*l+m+c,a=r[u],h=e+m;h=h<0?n+h:h%n;let g=t+f;g=g<0?n+g:g%n;let T=g*n+h;s[T]+=i*a}}addPointIndex(e){this.binaryPattern[e]=1;let t=this.size,i=~~(e/t),n=e-i*t;this.updateScore(n,i,1),this.count++}removePointIndex(e){this.binaryPattern[e]=0;let t=this.size,i=~~(e/t),n=e-i*t;this.updateScore(n,i,-1),this.count--}copy(e){this.resize(e.size),this.score.set(e.score),this.binaryPattern.set(e.binaryPattern),this.setSigma(e.sigma),this.count=e.count}};var pi=class{constructor(){this.random=Math.random,this.sigma=1.5,this.size=64,this.majorityPointsRatio=.1,this.samples=new ht(1),this.savedSamples=new ht(1)}generate(){let{samples:e,savedSamples:t,sigma:i,majorityPointsRatio:n,size:s}=this;e.resize(s),e.setSigma(i);let r=Math.floor(s*s*n),c=e.binaryPattern;un(c,r),ln(c,this.random);for(let u=0,a=c.length;u<a;u++)c[u]===1&&e.addPointIndex(u);for(;;){let u=e.findCluster();e.removePointIndex(u);let a=e.findVoid();if(u===a){e.addPointIndex(u);break}e.addPointIndex(a)}let l=new Uint32Array(s*s);t.copy(e);let m;for(m=e.count-1;m>=0;){let u=e.findCluster();e.removePointIndex(u),l[u]=m,m--}let f=s*s;for(m=t.count;m<f/2;){let u=t.findVoid();t.addPointIndex(u),l[u]=m,m++}for(t.invert();m<f;){let u=t.findCluster();t.removePointIndex(u),l[u]=m,m++}return{data:l,maxValue:f}}};function Fc(o){return o>=3?4:o}function Mc(o){switch(o){case 1:return Pc;case 2:return Rc;default:return mn}}var gi=class extends Ac{constructor(e=64,t=1){super(new Float32Array(4),1,1,mn,Ic),this.minFilter=fn,this.magFilter=fn,this.size=e,this.channels=t,this.update()}update(){let e=this.channels,t=this.size,i=new pi;i.channels=e,i.size=t;let n=Fc(e),s=Mc(n);(this.image.width!==t||s!==this.format)&&(this.image.width=t,this.image.height=t,this.image.data=new Float32Array(t**2*n),this.format=s,this.dispose());let r=this.image.data;for(let c=0,l=e;c<l;c++){let m=i.generate(),f=m.data,u=m.maxValue;for(let a=0,h=f.length;a<h;a++){let g=f[a]/u;r[a*n+c]=g}}this.needsUpdate=!0}};var dn=`

    struct PhysicalCamera {

        float focusDistance;
        float anamorphicRatio;
        float bokehSize;
        int apertureBlades;
        float apertureRotation;

    };

`;var hn=`

    struct EquirectHdrInfo {

        sampler2D marginalWeights;
        sampler2D conditionalWeights;
        sampler2D map;

        float totalSum;

    };

`;var pn=`

    #define RECT_AREA_LIGHT_TYPE 0
    #define CIRC_AREA_LIGHT_TYPE 1
    #define SPOT_LIGHT_TYPE 2
    #define DIR_LIGHT_TYPE 3
    #define POINT_LIGHT_TYPE 4

    struct LightsInfo {

        sampler2D tex;
        uint count;

    };

    struct Light {

        vec3 position;
        int type;

        vec3 color;
        float intensity;

        vec3 u;
        vec3 v;
        float area;

        // spot light fields
        float radius;
        float near;
        float decay;
        float distance;
        float coneCos;
        float penumbraCos;
        int iesProfile;

    };

    Light readLightInfo( sampler2D tex, uint index ) {

        uint i = index * 6u;

        vec4 s0 = texelFetch1D( tex, i + 0u );
        vec4 s1 = texelFetch1D( tex, i + 1u );
        vec4 s2 = texelFetch1D( tex, i + 2u );
        vec4 s3 = texelFetch1D( tex, i + 3u );

        Light l;
        l.position = s0.rgb;
        l.type = int( round( s0.a ) );

        l.color = s1.rgb;
        l.intensity = s1.a;

        l.u = s2.rgb;
        l.v = s3.rgb;
        l.area = s3.a;

        if ( l.type == SPOT_LIGHT_TYPE || l.type == POINT_LIGHT_TYPE ) {

            vec4 s4 = texelFetch1D( tex, i + 4u );
            vec4 s5 = texelFetch1D( tex, i + 5u );
            l.radius = s4.r;
            l.decay = s4.g;
            l.distance = s4.b;
            l.coneCos = s4.a;

            l.penumbraCos = s5.r;
            l.iesProfile = int( round( s5.g ) );

        } else {

            l.radius = 0.0;
            l.decay = 0.0;
            l.distance = 0.0;

            l.coneCos = 0.0;
            l.penumbraCos = 0.0;
            l.iesProfile = - 1;

        }

        return l;

    }

`;var gn=`

    struct Material {

        vec3 color;
        int map;

        float metalness;
        int metalnessMap;

        float roughness;
        int roughnessMap;

        float ior;
        float transmission;
        int transmissionMap;

        float emissiveIntensity;
        vec3 emissive;
        int emissiveMap;

        int normalMap;
        vec2 normalScale;

        float clearcoat;
        int clearcoatMap;
        int clearcoatNormalMap;
        vec2 clearcoatNormalScale;
        float clearcoatRoughness;
        int clearcoatRoughnessMap;

        int iridescenceMap;
        int iridescenceThicknessMap;
        float iridescence;
        float iridescenceIor;
        float iridescenceThicknessMinimum;
        float iridescenceThicknessMaximum;

        vec3 specularColor;
        int specularColorMap;

        float specularIntensity;
        int specularIntensityMap;
        bool thinFilm;

        vec3 attenuationColor;
        float attenuationDistance;

        int alphaMap;

        bool castShadow;
        float opacity;
        float alphaTest;

        float side;
        bool matte;

        float sheen;
        vec3 sheenColor;
        int sheenColorMap;
        float sheenRoughness;
        int sheenRoughnessMap;

        bool vertexColors;
        bool flatShading;
        bool transparent;
        bool fogVolume;

        mat3 mapTransform;
        mat3 metalnessMapTransform;
        mat3 roughnessMapTransform;
        mat3 transmissionMapTransform;
        mat3 emissiveMapTransform;
        mat3 normalMapTransform;
        mat3 clearcoatMapTransform;
        mat3 clearcoatNormalMapTransform;
        mat3 clearcoatRoughnessMapTransform;
        mat3 sheenColorMapTransform;
        mat3 sheenRoughnessMapTransform;
        mat3 iridescenceMapTransform;
        mat3 iridescenceThicknessMapTransform;
        mat3 specularColorMapTransform;
        mat3 specularIntensityMapTransform;
        mat3 alphaMapTransform;

    };

    mat3 readTextureTransform( sampler2D tex, uint index ) {

        mat3 textureTransform;

        vec4 row1 = texelFetch1D( tex, index );
        vec4 row2 = texelFetch1D( tex, index + 1u );

        textureTransform[0] = vec3(row1.r, row2.r, 0.0);
        textureTransform[1] = vec3(row1.g, row2.g, 0.0);
        textureTransform[2] = vec3(row1.b, row2.b, 1.0);

        return textureTransform;

    }

    Material readMaterialInfo( sampler2D tex, uint index ) {

        uint i = index * uint( MATERIAL_PIXELS );

        vec4 s0 = texelFetch1D( tex, i + 0u );
        vec4 s1 = texelFetch1D( tex, i + 1u );
        vec4 s2 = texelFetch1D( tex, i + 2u );
        vec4 s3 = texelFetch1D( tex, i + 3u );
        vec4 s4 = texelFetch1D( tex, i + 4u );
        vec4 s5 = texelFetch1D( tex, i + 5u );
        vec4 s6 = texelFetch1D( tex, i + 6u );
        vec4 s7 = texelFetch1D( tex, i + 7u );
        vec4 s8 = texelFetch1D( tex, i + 8u );
        vec4 s9 = texelFetch1D( tex, i + 9u );
        vec4 s10 = texelFetch1D( tex, i + 10u );
        vec4 s11 = texelFetch1D( tex, i + 11u );
        vec4 s12 = texelFetch1D( tex, i + 12u );
        vec4 s13 = texelFetch1D( tex, i + 13u );
        vec4 s14 = texelFetch1D( tex, i + 14u );

        Material m;
        m.color = s0.rgb;
        m.map = int( round( s0.a ) );

        m.metalness = s1.r;
        m.metalnessMap = int( round( s1.g ) );
        m.roughness = s1.b;
        m.roughnessMap = int( round( s1.a ) );

        m.ior = s2.r;
        m.transmission = s2.g;
        m.transmissionMap = int( round( s2.b ) );
        m.emissiveIntensity = s2.a;

        m.emissive = s3.rgb;
        m.emissiveMap = int( round( s3.a ) );

        m.normalMap = int( round( s4.r ) );
        m.normalScale = s4.gb;

        m.clearcoat = s4.a;
        m.clearcoatMap = int( round( s5.r ) );
        m.clearcoatRoughness = s5.g;
        m.clearcoatRoughnessMap = int( round( s5.b ) );
        m.clearcoatNormalMap = int( round( s5.a ) );
        m.clearcoatNormalScale = s6.rg;

        m.sheen = s6.a;
        m.sheenColor = s7.rgb;
        m.sheenColorMap = int( round( s7.a ) );
        m.sheenRoughness = s8.r;
        m.sheenRoughnessMap = int( round( s8.g ) );

        m.iridescenceMap = int( round( s8.b ) );
        m.iridescenceThicknessMap = int( round( s8.a ) );
        m.iridescence = s9.r;
        m.iridescenceIor = s9.g;
        m.iridescenceThicknessMinimum = s9.b;
        m.iridescenceThicknessMaximum = s9.a;

        m.specularColor = s10.rgb;
        m.specularColorMap = int( round( s10.a ) );

        m.specularIntensity = s11.r;
        m.specularIntensityMap = int( round( s11.g ) );
        m.thinFilm = bool( s11.b );

        m.attenuationColor = s12.rgb;
        m.attenuationDistance = s12.a;

        m.alphaMap = int( round( s13.r ) );

        m.opacity = s13.g;
        m.alphaTest = s13.b;
        m.side = s13.a;

        m.matte = bool( s14.r );
        m.castShadow = bool( s14.g );
        m.vertexColors = bool( int( s14.b ) & 1 );
        m.flatShading = bool( int( s14.b ) & 2 );
        m.fogVolume = bool( int( s14.b ) & 4 );
        m.transparent = bool( s14.a );

        uint firstTextureTransformIdx = i + 15u;

        // mat3( 1.0 ) is an identity matrix
        m.mapTransform = m.map == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx );
        m.metalnessMapTransform = m.metalnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 2u );
        m.roughnessMapTransform = m.roughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 4u );
        m.transmissionMapTransform = m.transmissionMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 6u );
        m.emissiveMapTransform = m.emissiveMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 8u );
        m.normalMapTransform = m.normalMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 10u );
        m.clearcoatMapTransform = m.clearcoatMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 12u );
        m.clearcoatNormalMapTransform = m.clearcoatNormalMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 14u );
        m.clearcoatRoughnessMapTransform = m.clearcoatRoughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 16u );
        m.sheenColorMapTransform = m.sheenColorMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 18u );
        m.sheenRoughnessMapTransform = m.sheenRoughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 20u );
        m.iridescenceMapTransform = m.iridescenceMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 22u );
        m.iridescenceThicknessMapTransform = m.iridescenceThicknessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 24u );
        m.specularColorMapTransform = m.specularColorMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 26u );
        m.specularIntensityMapTransform = m.specularIntensityMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 28u );
        m.alphaMapTransform = m.alphaMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 30u );

        return m;

    }

`;var vn=`

    struct SurfaceRecord {

        // surface type
        bool volumeParticle;

        // geometry
        vec3 faceNormal;
        bool frontFace;
        vec3 normal;
        mat3 normalBasis;
        mat3 normalInvBasis;

        // cached properties
        float eta;
        float f0;

        // material
        float roughness;
        float filteredRoughness;
        float metalness;
        vec3 color;
        vec3 emission;

        // transmission
        float ior;
        float transmission;
        bool thinFilm;
        vec3 attenuationColor;
        float attenuationDistance;

        // clearcoat
        vec3 clearcoatNormal;
        mat3 clearcoatBasis;
        mat3 clearcoatInvBasis;
        float clearcoat;
        float clearcoatRoughness;
        float filteredClearcoatRoughness;

        // sheen
        float sheen;
        vec3 sheenColor;
        float sheenRoughness;

        // iridescence
        float iridescence;
        float iridescenceIor;
        float iridescenceThickness;

        // specular
        vec3 specularColor;
        float specularIntensity;
    };

    SurfaceRecord initSurfaceRecord() {
        return SurfaceRecord( false, vec3( 0.0 ), false, vec3( 0.0 ), mat3( 1.0 ), mat3( 1.0 ), 0.0, 0.0, 0.0, 0.0, 0.0, vec3( 0.0 ), vec3( 0.0 ), 0.0, 0.0, false, vec3( 0.0 ), 0.0, vec3( 0.0 ), mat3( 1.0 ), mat3( 1.0 ), 0.0, 0.0, 0.0, 0.0, vec3( 0.0 ), 0.0, 0.0, 0.0, 0.0, vec3( 0.0 ), 0.0 );
    }

    struct ScatterRecord {
        float specularPdf;
        float pdf;
        vec3 direction;
        vec3 color;
    };

`;var xn=`

    // samples the the given environment map in the given direction
    vec3 sampleEquirectColor( sampler2D envMap, vec3 direction ) {

        return texture2D( envMap, equirectDirectionToUv( direction ) ).rgb;

    }

    // gets the pdf of the given direction to sample
    float equirectDirectionPdf( vec3 direction ) {

        vec2 uv = equirectDirectionToUv( direction );
        float theta = uv.y * PI;
        float sinTheta = sin( theta );
        if ( sinTheta == 0.0 ) {

            return 0.0;

        }

        return 1.0 / ( 2.0 * PI * PI * sinTheta );

    }

    // samples the color given env map with CDF and returns the pdf of the direction
    float sampleEquirect( vec3 direction, inout vec3 color ) {

        float totalSum = envMapInfo.totalSum;
        if ( totalSum == 0.0 ) {

            color = vec3( 0.0 );
            return 1.0;

        }

        vec2 uv = equirectDirectionToUv( direction );
        color = texture2D( envMapInfo.map, uv ).rgb;

        float lum = luminance( color );
        ivec2 resolution = textureSize( envMapInfo.map, 0 );
        float pdf = lum / totalSum;

        return float( resolution.x * resolution.y ) * pdf * equirectDirectionPdf( direction );

    }

    // samples a direction of the envmap with color and retrieves pdf
    float sampleEquirectProbability( vec2 r, inout vec3 color, inout vec3 direction ) {

        // sample env map cdf
        float v = texture2D( envMapInfo.marginalWeights, vec2( r.x, 0.0 ) ).x;
        float u = texture2D( envMapInfo.conditionalWeights, vec2( r.y, v ) ).x;
        vec2 uv = vec2( u, v );

        vec3 derivedDirection = equirectUvToDirection( uv );
        direction = derivedDirection;
        color = texture2D( envMapInfo.map, uv ).rgb;

        float totalSum = envMapInfo.totalSum;
        float lum = luminance( color );
        ivec2 resolution = textureSize( envMapInfo.map, 0 );
        float pdf = lum / totalSum;

        return float( resolution.x * resolution.y ) * pdf * equirectDirectionPdf( direction );

    }
`;var yn=`

    float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {

        return smoothstep( coneCosine, penumbraCosine, angleCosine );

    }

    float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {

        // based upon Frostbite 3 Moving to Physically-based Rendering
        // page 32, equation 26: E[window1]
        // https://seblagarde.files.wordpress.com/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf
        float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), EPSILON );

        if ( cutoffDistance > 0.0 ) {

            distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );

        }

        return distanceFalloff;

    }

    float getPhotometricAttenuation( sampler2DArray iesProfiles, int iesProfile, vec3 posToLight, vec3 lightDir, vec3 u, vec3 v ) {

        float cosTheta = dot( posToLight, lightDir );
        float angle = acos( cosTheta ) / PI;

        return texture2D( iesProfiles, vec3( angle, 0.0, iesProfile ) ).r;

    }

    struct LightRecord {

        float dist;
        vec3 direction;
        float pdf;
        vec3 emission;
        int type;

    };

    bool intersectLightAtIndex( sampler2D lights, vec3 rayOrigin, vec3 rayDirection, uint l, inout LightRecord lightRec ) {

        bool didHit = false;
        Light light = readLightInfo( lights, l );

        vec3 u = light.u;
        vec3 v = light.v;

        // check for backface
        vec3 normal = normalize( cross( u, v ) );
        if ( dot( normal, rayDirection ) > 0.0 ) {

            u *= 1.0 / dot( u, u );
            v *= 1.0 / dot( v, v );

            float dist;

            // MIS / light intersection is not supported for punctual lights.
            if(
                ( light.type == RECT_AREA_LIGHT_TYPE && intersectsRectangle( light.position, normal, u, v, rayOrigin, rayDirection, dist ) ) ||
                ( light.type == CIRC_AREA_LIGHT_TYPE && intersectsCircle( light.position, normal, u, v, rayOrigin, rayDirection, dist ) )
            ) {

                float cosTheta = dot( rayDirection, normal );
                didHit = true;
                lightRec.dist = dist;
                lightRec.pdf = ( dist * dist ) / ( light.area * cosTheta );
                lightRec.emission = light.color * light.intensity;
                lightRec.direction = rayDirection;
                lightRec.type = light.type;

            }

        }

        return didHit;

    }

    LightRecord randomAreaLightSample( Light light, vec3 rayOrigin, vec2 ruv ) {

        vec3 randomPos;
        if( light.type == RECT_AREA_LIGHT_TYPE ) {

            // rectangular area light
            randomPos = light.position + light.u * ( ruv.x - 0.5 ) + light.v * ( ruv.y - 0.5 );

        } else if( light.type == CIRC_AREA_LIGHT_TYPE ) {

            // circular area light
            float r = 0.5 * sqrt( ruv.x );
            float theta = ruv.y * 2.0 * PI;
            float x = r * cos( theta );
            float y = r * sin( theta );

            randomPos = light.position + light.u * x + light.v * y;

        }

        vec3 toLight = randomPos - rayOrigin;
        float lightDistSq = dot( toLight, toLight );
        float dist = sqrt( lightDistSq );
        vec3 direction = toLight / dist;
        vec3 lightNormal = normalize( cross( light.u, light.v ) );

        LightRecord lightRec;
        lightRec.type = light.type;
        lightRec.emission = light.color * light.intensity;
        lightRec.dist = dist;
        lightRec.direction = direction;

        // TODO: the denominator is potentially zero
        lightRec.pdf = lightDistSq / ( light.area * dot( direction, lightNormal ) );

        return lightRec;

    }

    LightRecord randomSpotLightSample( Light light, sampler2DArray iesProfiles, vec3 rayOrigin, vec2 ruv ) {

        float radius = light.radius * sqrt( ruv.x );
        float theta = ruv.y * 2.0 * PI;
        float x = radius * cos( theta );
        float y = radius * sin( theta );

        vec3 u = light.u;
        vec3 v = light.v;
        vec3 normal = normalize( cross( u, v ) );

        float angle = acos( light.coneCos );
        float angleTan = tan( angle );
        float startDistance = light.radius / max( angleTan, EPSILON );

        vec3 randomPos = light.position - normal * startDistance + u * x + v * y;
        vec3 toLight = randomPos - rayOrigin;
        float lightDistSq = dot( toLight, toLight );
        float dist = sqrt( lightDistSq );

        vec3 direction = toLight / max( dist, EPSILON );
        float cosTheta = dot( direction, normal );

        float spotAttenuation = light.iesProfile != - 1 ?
            getPhotometricAttenuation( iesProfiles, light.iesProfile, direction, normal, u, v ) :
            getSpotAttenuation( light.coneCos, light.penumbraCos, cosTheta );

        float distanceAttenuation = getDistanceAttenuation( dist, light.distance, light.decay );
        LightRecord lightRec;
        lightRec.type = light.type;
        lightRec.dist = dist;
        lightRec.direction = direction;
        lightRec.emission = light.color * light.intensity * distanceAttenuation * spotAttenuation;
        lightRec.pdf = 1.0;

        return lightRec;

    }

    LightRecord randomLightSample( sampler2D lights, sampler2DArray iesProfiles, uint lightCount, vec3 rayOrigin, vec3 ruv ) {

        LightRecord result;

        // pick a random light
        uint l = uint( ruv.x * float( lightCount ) );
        Light light = readLightInfo( lights, l );

        if ( light.type == SPOT_LIGHT_TYPE ) {

            result = randomSpotLightSample( light, iesProfiles, rayOrigin, ruv.yz );

        } else if ( light.type == POINT_LIGHT_TYPE ) {

            vec3 lightRay = light.u - rayOrigin;
            float lightDist = length( lightRay );
            float cutoffDistance = light.distance;
            float distanceFalloff = 1.0 / max( pow( lightDist, light.decay ), 0.01 );
            if ( cutoffDistance > 0.0 ) {

                distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDist / cutoffDistance ) ) );

            }

            LightRecord rec;
            rec.direction = normalize( lightRay );
            rec.dist = length( lightRay );
            rec.pdf = 1.0;
            rec.emission = light.color * light.intensity * distanceFalloff;
            rec.type = light.type;
            result = rec;

        } else if ( light.type == DIR_LIGHT_TYPE ) {

            LightRecord rec;
            rec.dist = 1e10;
            rec.direction = light.u;
            rec.pdf = 1.0;
            rec.emission = light.color * light.intensity;
            rec.type = light.type;

            result = rec;

        } else {

            // sample the light
            result = randomAreaLightSample( light, rayOrigin, ruv.yz );

        }

        return result;

    }

`;var bn=`

    vec3 sampleHemisphere( vec3 n, vec2 uv ) {

        // https://www.rorydriscoll.com/2009/01/07/better-sampling/
        // https://graphics.pixar.com/library/OrthonormalB/paper.pdf
        float sign = n.z == 0.0 ? 1.0 : sign( n.z );
        float a = - 1.0 / ( sign + n.z );
        float b = n.x * n.y * a;
        vec3 b1 = vec3( 1.0 + sign * n.x * n.x * a, sign * b, - sign * n.x );
        vec3 b2 = vec3( b, sign + n.y * n.y * a, - n.y );

        float r = sqrt( uv.x );
        float theta = 2.0 * PI * uv.y;
        float x = r * cos( theta );
        float y = r * sin( theta );
        return x * b1 + y * b2 + sqrt( 1.0 - uv.x ) * n;

    }

    vec2 sampleTriangle( vec2 a, vec2 b, vec2 c, vec2 r ) {

        // get the edges of the triangle and the diagonal across the
        // center of the parallelogram
        vec2 e1 = a - b;
        vec2 e2 = c - b;
        vec2 diag = normalize( e1 + e2 );

        // pick the point in the parallelogram
        if ( r.x + r.y > 1.0 ) {

            r = vec2( 1.0 ) - r;

        }

        return e1 * r.x + e2 * r.y;

    }

    vec2 sampleCircle( vec2 uv ) {

        float angle = 2.0 * PI * uv.x;
        float radius = sqrt( uv.y );
        return vec2( cos( angle ), sin( angle ) ) * radius;

    }

    vec3 sampleSphere( vec2 uv ) {

        float u = ( uv.x - 0.5 ) * 2.0;
        float t = uv.y * PI * 2.0;
        float f = sqrt( 1.0 - u * u );

        return vec3( f * cos( t ), f * sin( t ), u );

    }

    vec2 sampleRegularPolygon( int sides, vec3 uvw ) {

        sides = max( sides, 3 );

        vec3 r = uvw;
        float anglePerSegment = 2.0 * PI / float( sides );
        float segment = floor( float( sides ) * r.x );

        float angle1 = anglePerSegment * segment;
        float angle2 = angle1 + anglePerSegment;
        vec2 a = vec2( sin( angle1 ), cos( angle1 ) );
        vec2 b = vec2( 0.0, 0.0 );
        vec2 c = vec2( sin( angle2 ), cos( angle2 ) );

        return sampleTriangle( a, b, c, r.yz );

    }

    // samples an aperture shape with the given number of sides. 0 means circle
    vec2 sampleAperture( int blades, vec3 uvw ) {

        return blades == 0 ?
            sampleCircle( uvw.xy ) :
            sampleRegularPolygon( blades, uvw );

    }


`;var Tn=`

    bool totalInternalReflection( float cosTheta, float eta ) {

        float sinTheta = sqrt( 1.0 - cosTheta * cosTheta );
        return eta * sinTheta > 1.0;

    }

    // https://google.github.io/filament/Filament.md.html#materialsystem/diffusebrdf
    float schlickFresnel( float cosine, float f0 ) {

        return f0 + ( 1.0 - f0 ) * pow( 1.0 - cosine, 5.0 );

    }

    vec3 schlickFresnel( float cosine, vec3 f0 ) {

        return f0 + ( 1.0 - f0 ) * pow( 1.0 - cosine, 5.0 );

    }

    vec3 schlickFresnel( float cosine, vec3 f0, vec3 f90 ) {

        return f0 + ( f90 - f0 ) * pow( 1.0 - cosine, 5.0 );

    }

    float dielectricFresnel( float cosThetaI, float eta ) {

        // https://schuttejoe.github.io/post/disneybsdf/
        float ni = eta;
        float nt = 1.0;

        // Check for total internal reflection
        float sinThetaISq = 1.0f - cosThetaI * cosThetaI;
        float sinThetaTSq = eta * eta * sinThetaISq;
        if( sinThetaTSq >= 1.0 ) {

            return 1.0;

        }

        float sinThetaT = sqrt( sinThetaTSq );

        float cosThetaT = sqrt( max( 0.0, 1.0f - sinThetaT * sinThetaT ) );
        float rParallel = ( ( nt * cosThetaI ) - ( ni * cosThetaT ) ) / ( ( nt * cosThetaI ) + ( ni * cosThetaT ) );
        float rPerpendicular = ( ( ni * cosThetaI ) - ( nt * cosThetaT ) ) / ( ( ni * cosThetaI ) + ( nt * cosThetaT ) );
        return ( rParallel * rParallel + rPerpendicular * rPerpendicular ) / 2.0;

    }

    // https://raytracing.github.io/books/RayTracingInOneWeekend.html#dielectrics/schlickapproximation
    float iorRatioToF0( float eta ) {

        return pow( ( 1.0 - eta ) / ( 1.0 + eta ), 2.0 );

    }

    vec3 evaluateFresnel( float cosTheta, float eta, vec3 f0, vec3 f90 ) {

        if ( totalInternalReflection( cosTheta, eta ) ) {

            return f90;

        }

        return schlickFresnel( cosTheta, f0, f90 );

    }

    // TODO: disney fresnel was removed and replaced with this fresnel function to better align with
    // the glTF but is causing blown out pixels. Should be revisited
    // float evaluateFresnelWeight( float cosTheta, float eta, float f0 ) {

    // 	if ( totalInternalReflection( cosTheta, eta ) ) {

    // 		return 1.0;

    // 	}

    // 	return schlickFresnel( cosTheta, f0 );

    // }

    // https://schuttejoe.github.io/post/disneybsdf/
    float disneyFresnel( vec3 wo, vec3 wi, vec3 wh, float f0, float eta, float metalness ) {

        float dotHV = dot( wo, wh );
        if ( totalInternalReflection( dotHV, eta ) ) {

            return 1.0;

        }

        float dotHL = dot( wi, wh );
        float dielectricFresnel = dielectricFresnel( abs( dotHV ), eta );
        float metallicFresnel = schlickFresnel( dotHL, f0 );

        return mix( dielectricFresnel, metallicFresnel, metalness );

    }

`;var wn=`

    // Fast arccos approximation used to remove banding artifacts caused by numerical errors in acos.
    // This is a cubic Lagrange interpolating polynomial for x = [-1, -1/2, 0, 1/2, 1].
    // For more information see: https://github.com/gkjohnson/three-gpu-pathtracer/pull/171#issuecomment-1152275248
    float acosApprox( float x ) {

        x = clamp( x, -1.0, 1.0 );
        return ( - 0.69813170079773212 * x * x - 0.87266462599716477 ) * x + 1.5707963267948966;

    }

    // An acos with input values bound to the range [-1, 1].
    float acosSafe( float x ) {

        return acos( clamp( x, -1.0, 1.0 ) );

    }

    float saturateCos( float val ) {

        return clamp( val, 0.001, 1.0 );

    }

    float square( float t ) {

        return t * t;

    }

    vec2 square( vec2 t ) {

        return t * t;

    }

    vec3 square( vec3 t ) {

        return t * t;

    }

    vec4 square( vec4 t ) {

        return t * t;

    }

    vec2 rotateVector( vec2 v, float t ) {

        float ac = cos( t );
        float as = sin( t );
        return vec2(
            v.x * ac - v.y * as,
            v.x * as + v.y * ac
        );

    }

    // forms a basis with the normal vector as Z
    mat3 getBasisFromNormal( vec3 normal ) {

        vec3 other;
        if ( abs( normal.x ) > 0.5 ) {

            other = vec3( 0.0, 1.0, 0.0 );

        } else {

            other = vec3( 1.0, 0.0, 0.0 );

        }

        vec3 ortho = normalize( cross( normal, other ) );
        vec3 ortho2 = normalize( cross( normal, ortho ) );
        return mat3( ortho2, ortho, normal );

    }

`;var Sn=`

    // Finds the point where the ray intersects the plane defined by u and v and checks if this point
    // falls in the bounds of the rectangle on that same plane.
    // Plane intersection: https://lousodrome.net/blog/light/2020/07/03/intersection-of-a-ray-and-a-plane/
    bool intersectsRectangle( vec3 center, vec3 normal, vec3 u, vec3 v, vec3 rayOrigin, vec3 rayDirection, inout float dist ) {

        float t = dot( center - rayOrigin, normal ) / dot( rayDirection, normal );

        if ( t > EPSILON ) {

            vec3 p = rayOrigin + rayDirection * t;
            vec3 vi = p - center;

            // check if p falls inside the rectangle
            float a1 = dot( u, vi );
            if ( abs( a1 ) <= 0.5 ) {

                float a2 = dot( v, vi );
                if ( abs( a2 ) <= 0.5 ) {

                    dist = t;
                    return true;

                }

            }

        }

        return false;

    }

    // Finds the point where the ray intersects the plane defined by u and v and checks if this point
    // falls in the bounds of the circle on that same plane. See above URL for a description of the plane intersection algorithm.
    bool intersectsCircle( vec3 position, vec3 normal, vec3 u, vec3 v, vec3 rayOrigin, vec3 rayDirection, inout float dist ) {

        float t = dot( position - rayOrigin, normal ) / dot( rayDirection, normal );

        if ( t > EPSILON ) {

            vec3 hit = rayOrigin + rayDirection * t;
            vec3 vi = hit - position;

            float a1 = dot( u, vi );
            float a2 = dot( v, vi );

            if( length( vec2( a1, a2 ) ) <= 0.5 ) {

                dist = t;
                return true;

            }

        }

        return false;

    }

`;var _n=`

    // add texel fetch functions for texture arrays
    vec4 texelFetch1D( sampler2DArray tex, int layer, uint index ) {

        uint width = uint( textureSize( tex, 0 ).x );
        uvec2 uv;
        uv.x = index % width;
        uv.y = index / width;

        return texelFetch( tex, ivec3( uv, layer ), 0 );

    }

    vec4 textureSampleBarycoord( sampler2DArray tex, int layer, vec3 barycoord, uvec3 faceIndices ) {

        return
            barycoord.x * texelFetch1D( tex, layer, faceIndices.x ) +
            barycoord.y * texelFetch1D( tex, layer, faceIndices.y ) +
            barycoord.z * texelFetch1D( tex, layer, faceIndices.z );

    }

`;var vi=`

    // TODO: possibly this should be renamed something related to material or path tracing logic

    #ifndef RAY_OFFSET
    #define RAY_OFFSET 1e-4
    #endif

    // adjust the hit point by the surface normal by a factor of some offset and the
    // maximum component-wise value of the current point to accommodate floating point
    // error as values increase.
    vec3 stepRayOrigin( vec3 rayOrigin, vec3 rayDirection, vec3 offset, float dist ) {

        vec3 point = rayOrigin + rayDirection * dist;
        vec3 absPoint = abs( point );
        float maxPoint = max( absPoint.x, max( absPoint.y, absPoint.z ) );
        return point + offset * max( ( maxPoint + 1.0 ) * RAY_OFFSET, 1e-5 );

    }

    // https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_volume/README.md#attenuation
    vec3 transmissionAttenuation( float dist, vec3 attColor, float attDist ) {

        vec3 ot = - log( attColor ) / attDist;
        return exp( - ot * dist );

    }

    vec3 getHalfVector( vec3 wi, vec3 wo, float eta ) {

        // get the half vector - assuming if the light incident vector is on the other side
        // of the that it's transmissive.
        vec3 h;
        if ( wi.z > 0.0 ) {

            h = normalize( wi + wo );

        } else {

            // Scale by the ior ratio to retrieve the appropriate half vector
            // From Section 2.2 on computing the transmission half vector:
            // https://blog.selfshadow.com/publications/s2015-shading-course/burley/s2015_pbs_disney_bsdf_notes.pdf
            h = normalize( wi + wo * eta );

        }

        h *= sign( h.z );
        return h;

    }

    vec3 getHalfVector( vec3 a, vec3 b ) {

        return normalize( a + b );

    }

    // The discrepancy between interpolated surface normal and geometry normal can cause issues when a ray
    // is cast that is on the top side of the geometry normal plane but below the surface normal plane. If
    // we find a ray like that we ignore it to avoid artifacts.
    // This function returns if the direction is on the same side of both planes.
    bool isDirectionValid( vec3 direction, vec3 surfaceNormal, vec3 geometryNormal ) {

        bool aboveSurfaceNormal = dot( direction, surfaceNormal ) > 0.0;
        bool aboveGeometryNormal = dot( direction, geometryNormal ) > 0.0;
        return aboveSurfaceNormal == aboveGeometryNormal;

    }

    // ray sampling x and z are swapped to align with expected background view
    vec2 equirectDirectionToUv( vec3 direction ) {

        // from Spherical.setFromCartesianCoords
        vec2 uv = vec2( atan( direction.z, direction.x ), acos( direction.y ) );
        uv /= vec2( 2.0 * PI, PI );

        // apply adjustments to get values in range [0, 1] and y right side up
        uv.x += 0.5;
        uv.y = 1.0 - uv.y;
        return uv;

    }

    vec3 equirectUvToDirection( vec2 uv ) {

        // undo above adjustments
        uv.x -= 0.5;
        uv.y = 1.0 - uv.y;

        // from Vector3.setFromSphericalCoords
        float theta = uv.x * 2.0 * PI;
        float phi = uv.y * PI;

        float sinPhi = sin( phi );

        return vec3( sinPhi * cos( theta ), cos( phi ), sinPhi * sin( theta ) );

    }

    // power heuristic for multiple importance sampling
    float misHeuristic( float a, float b ) {

        float aa = a * a;
        float bb = b * b;
        return aa / ( aa + bb );

    }

    // tentFilter from Peter Shirley's 'Realistic Ray Tracing (2nd Edition)' book, pg. 60
    // erichlof/THREE.js-PathTracing-Renderer/
    float tentFilter( float x ) {

        return x < 0.5 ? sqrt( 2.0 * x ) - 1.0 : 1.0 - sqrt( 2.0 - ( 2.0 * x ) );

    }
`;var pr=`

    // https://www.shadertoy.com/view/wltcRS
    uvec4 WHITE_NOISE_SEED;

    void rng_initialize( vec2 p, int frame ) {

        // white noise seed
        WHITE_NOISE_SEED = uvec4( p, uint( frame ), uint( p.x ) + uint( p.y ) );

    }

    // https://www.pcg-random.org/
    void pcg4d( inout uvec4 v ) {

        v = v * 1664525u + 1013904223u;
        v.x += v.y * v.w;
        v.y += v.z * v.x;
        v.z += v.x * v.y;
        v.w += v.y * v.z;
        v = v ^ ( v >> 16u );
        v.x += v.y*v.w;
        v.y += v.z*v.x;
        v.z += v.x*v.y;
        v.w += v.y*v.z;

    }

    // returns [ 0, 1 ]
    float pcgRand() {

        pcg4d( WHITE_NOISE_SEED );
        return float( WHITE_NOISE_SEED.x ) / float( 0xffffffffu );

    }

    vec2 pcgRand2() {

        pcg4d( WHITE_NOISE_SEED );
        return vec2( WHITE_NOISE_SEED.xy ) / float(0xffffffffu);

    }

    vec3 pcgRand3() {

        pcg4d( WHITE_NOISE_SEED );
        return vec3( WHITE_NOISE_SEED.xyz ) / float( 0xffffffffu );

    }

    vec4 pcgRand4() {

        pcg4d( WHITE_NOISE_SEED );
        return vec4( WHITE_NOISE_SEED ) / float( 0xffffffffu );

    }
`;var An=`

    uniform sampler2D stratifiedTexture;
    uniform sampler2D stratifiedOffsetTexture;

    uint sobolPixelIndex = 0u;
    uint sobolPathIndex = 0u;
    uint sobolBounceIndex = 0u;
    vec4 pixelSeed = vec4( 0 );

    vec4 rand4( int v ) {

        ivec2 uv = ivec2( v, sobolBounceIndex );
        vec4 stratifiedSample = texelFetch( stratifiedTexture, uv, 0 );
        return fract( stratifiedSample + pixelSeed.r ); // blue noise + stratified samples

    }

    vec3 rand3( int v ) {

        return rand4( v ).xyz;

    }

    vec2 rand2( int v ) {

        return rand4( v ).xy;

    }

    float rand( int v ) {

        return rand4( v ).x;

    }

    void rng_initialize( vec2 screenCoord, int frame ) {

        // tile the small noise texture across the entire screen
        ivec2 noiseSize = ivec2( textureSize( stratifiedOffsetTexture, 0 ) );
        ivec2 pixel = ivec2( screenCoord.xy ) % noiseSize;
        vec2 pixelWidth = 1.0 / vec2( noiseSize );
        vec2 uv = vec2( pixel ) * pixelWidth + pixelWidth * 0.5;

        // note that using "texelFetch" here seems to break Android for some reason
        pixelSeed = texture( stratifiedOffsetTexture, uv );

    }

`;var In=`

    // diffuse
    float diffuseEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

        // https://schuttejoe.github.io/post/disneybsdf/
        float fl = schlickFresnel( wi.z, 0.0 );
        float fv = schlickFresnel( wo.z, 0.0 );

        float metalFactor = ( 1.0 - surf.metalness );
        float transFactor = ( 1.0 - surf.transmission );
        float rr = 0.5 + 2.0 * surf.roughness * fl * fl;
        float retro = rr * ( fl + fv + fl * fv * ( rr - 1.0f ) );
        float lambert = ( 1.0f - 0.5f * fl ) * ( 1.0f - 0.5f * fv );

        // TODO: subsurface approx?

        // float F = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
        float F = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );
        color = ( 1.0 - F ) * transFactor * metalFactor * wi.z * surf.color * ( retro + lambert ) / PI;

        return wi.z / PI;

    }

    vec3 diffuseDirection( vec3 wo, SurfaceRecord surf ) {

        vec3 lightDirection = sampleSphere( rand2( 11 ) );
        lightDirection.z += 1.0;
        lightDirection = normalize( lightDirection );

        return lightDirection;

    }

    // specular
    float specularEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

        // if roughness is set to 0 then D === NaN which results in black pixels
        float metalness = surf.metalness;
        float roughness = surf.filteredRoughness;

        float eta = surf.eta;
        float f0 = surf.f0;

        vec3 f0Color = mix( f0 * surf.specularColor * surf.specularIntensity, surf.color, surf.metalness );
        vec3 f90Color = vec3( mix( surf.specularIntensity, 1.0, surf.metalness ) );
        vec3 F = evaluateFresnel( dot( wo, wh ), eta, f0Color, f90Color );

        vec3 iridescenceF = evalIridescence( 1.0, surf.iridescenceIor, dot( wi, wh ), surf.iridescenceThickness, f0Color );
        F = mix( F, iridescenceF,  surf.iridescence );

        // PDF
        // See 14.1.1 Microfacet BxDFs in https://www.pbr-book.org/
        float incidentTheta = acos( wo.z );
        float G = ggxShadowMaskG2( wi, wo, roughness );
        float D = ggxDistribution( wh, roughness );
        float G1 = ggxShadowMaskG1( incidentTheta, roughness );
        float ggxPdf = D * G1 * max( 0.0, abs( dot( wo, wh ) ) ) / abs ( wo.z );

        color = wi.z * F * G * D / ( 4.0 * abs( wi.z * wo.z ) );
        return ggxPdf / ( 4.0 * dot( wo, wh ) );

    }

    vec3 specularDirection( vec3 wo, SurfaceRecord surf ) {

        // sample ggx vndf distribution which gives a new normal
        float roughness = surf.filteredRoughness;
        vec3 halfVector = ggxDirection(
            wo,
            vec2( roughness ),
            rand2( 12 )
        );

        // apply to new ray by reflecting off the new normal
        return - reflect( wo, halfVector );

    }


    // transmission
    /*
    float transmissionEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

        // See section 4.2 in https://www.cs.cornell.edu/~srm/publications/EGSR07-btdf.pdf

        float filteredRoughness = surf.filteredRoughness;
        float eta = surf.eta;
        bool frontFace = surf.frontFace;
        bool thinFilm = surf.thinFilm;

        color = surf.transmission * surf.color;

        float denom = pow( eta * dot( wi, wh ) + dot( wo, wh ), 2.0 );
        return ggxPDF( wo, wh, filteredRoughness ) / denom;

    }

    vec3 transmissionDirection( vec3 wo, SurfaceRecord surf ) {

        float filteredRoughness = surf.filteredRoughness;
        float eta = surf.eta;
        bool frontFace = surf.frontFace;

        // sample ggx vndf distribution which gives a new normal
        vec3 halfVector = ggxDirection(
            wo,
            vec2( filteredRoughness ),
            rand2( 13 )
        );

        vec3 lightDirection = refract( normalize( - wo ), halfVector, eta );
        if ( surf.thinFilm ) {

            lightDirection = - refract( normalize( - lightDirection ), - vec3( 0.0, 0.0, 1.0 ), 1.0 / eta );

        }

        return normalize( lightDirection );

    }
    */

    // TODO: This is just using a basic cosine-weighted specular distribution with an
    // incorrect PDF value at the moment. Update it to correctly use a GGX distribution
    float transmissionEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

        color = surf.transmission * surf.color;

        // PDF
        // float F = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
        // float F = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );
        // if ( F >= 1.0 ) {

        // 	return 0.0;

        // }

        // return 1.0 / ( 1.0 - F );

        // reverted to previous to transmission. The above was causing black pixels
        float eta = surf.eta;
        float f0 = surf.f0;
        float cosTheta = min( wo.z, 1.0 );
        float sinTheta = sqrt( 1.0 - cosTheta * cosTheta );
        float reflectance = schlickFresnel( cosTheta, f0 );
        bool cannotRefract = eta * sinTheta > 1.0;
        if ( cannotRefract ) {

            return 0.0;

        }

        return 1.0 / ( 1.0 - reflectance );

    }

    vec3 transmissionDirection( vec3 wo, SurfaceRecord surf ) {

        float roughness = surf.filteredRoughness;
        float eta = surf.eta;
        vec3 halfVector = normalize( vec3( 0.0, 0.0, 1.0 ) + sampleSphere( rand2( 13 ) ) * roughness );
        vec3 lightDirection = refract( normalize( - wo ), halfVector, eta );

        if ( surf.thinFilm ) {

            lightDirection = - refract( normalize( - lightDirection ), - vec3( 0.0, 0.0, 1.0 ), 1.0 / eta );

        }
        return normalize( lightDirection );

    }

    // clearcoat
    float clearcoatEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

        float ior = 1.5;
        float f0 = iorRatioToF0( ior );
        bool frontFace = surf.frontFace;
        float roughness = surf.filteredClearcoatRoughness;

        float eta = frontFace ? 1.0 / ior : ior;
        float G = ggxShadowMaskG2( wi, wo, roughness );
        float D = ggxDistribution( wh, roughness );
        float F = schlickFresnel( dot( wi, wh ), f0 );

        float fClearcoat = F * D * G / ( 4.0 * abs( wi.z * wo.z ) );
        color = color * ( 1.0 - surf.clearcoat * F ) + fClearcoat * surf.clearcoat * wi.z;

        // PDF
        // See equation (27) in http://jcgt.org/published/0003/02/03/
        return ggxPDF( wo, wh, roughness ) / ( 4.0 * dot( wi, wh ) );

    }

    vec3 clearcoatDirection( vec3 wo, SurfaceRecord surf ) {

        // sample ggx vndf distribution which gives a new normal
        float roughness = surf.filteredClearcoatRoughness;
        vec3 halfVector = ggxDirection(
            wo,
            vec2( roughness ),
            rand2( 14 )
        );

        // apply to new ray by reflecting off the new normal
        return - reflect( wo, halfVector );

    }

    // sheen
    vec3 sheenColor( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf ) {

        float cosThetaO = saturateCos( wo.z );
        float cosThetaI = saturateCos( wi.z );
        float cosThetaH = wh.z;

        float D = velvetD( cosThetaH, surf.sheenRoughness );
        float G = velvetG( cosThetaO, cosThetaI, surf.sheenRoughness );

        // See equation (1) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
        vec3 color = surf.sheenColor;
        color *= D * G / ( 4.0 * abs( cosThetaO * cosThetaI ) );
        color *= wi.z;

        return color;

    }

    // bsdf
    void getLobeWeights(
        vec3 wo, vec3 wi, vec3 wh, vec3 clearcoatWo, SurfaceRecord surf,
        inout float diffuseWeight, inout float specularWeight, inout float transmissionWeight, inout float clearcoatWeight
    ) {

        float metalness = surf.metalness;
        float transmission = surf.transmission;
        // float fEstimate = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
        float fEstimate = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );

        float transSpecularProb = mix( max( 0.25, fEstimate ), 1.0, metalness );
        float diffSpecularProb = 0.5 + 0.5 * metalness;

        diffuseWeight = ( 1.0 - transmission ) * ( 1.0 - diffSpecularProb );
        specularWeight = transmission * transSpecularProb + ( 1.0 - transmission ) * diffSpecularProb;
        transmissionWeight = transmission * ( 1.0 - transSpecularProb );
        clearcoatWeight = surf.clearcoat * schlickFresnel( clearcoatWo.z, 0.04 );

        float totalWeight = diffuseWeight + specularWeight + transmissionWeight + clearcoatWeight;
        diffuseWeight /= totalWeight;
        specularWeight /= totalWeight;
        transmissionWeight /= totalWeight;
        clearcoatWeight /= totalWeight;
    }

    float bsdfEval(
        vec3 wo, vec3 clearcoatWo, vec3 wi, vec3 clearcoatWi, SurfaceRecord surf,
        float diffuseWeight, float specularWeight, float transmissionWeight, float clearcoatWeight, inout float specularPdf, inout vec3 color
    ) {

        float metalness = surf.metalness;
        float transmission = surf.transmission;

        float spdf = 0.0;
        float dpdf = 0.0;
        float tpdf = 0.0;
        float cpdf = 0.0;
        color = vec3( 0.0 );

        vec3 halfVector = getHalfVector( wi, wo, surf.eta );

        // diffuse
        if ( diffuseWeight > 0.0 && wi.z > 0.0 ) {

            dpdf = diffuseEval( wo, wi, halfVector, surf, color );
            color *= 1.0 - surf.transmission;

        }

        // ggx specular
        if ( specularWeight > 0.0 && wi.z > 0.0 ) {

            vec3 outColor;
            spdf = specularEval( wo, wi, getHalfVector( wi, wo ), surf, outColor );
            color += outColor;

        }

        // transmission
        if ( transmissionWeight > 0.0 && wi.z < 0.0 ) {

            tpdf = transmissionEval( wo, wi, halfVector, surf, color );

        }

        // sheen
        color *= mix( 1.0, sheenAlbedoScaling( wo, wi, surf ), surf.sheen );
        color += sheenColor( wo, wi, halfVector, surf ) * surf.sheen;

        // clearcoat
        if ( clearcoatWi.z >= 0.0 && clearcoatWeight > 0.0 ) {

            vec3 clearcoatHalfVector = getHalfVector( clearcoatWo, clearcoatWi );
            cpdf = clearcoatEval( clearcoatWo, clearcoatWi, clearcoatHalfVector, surf, color );

        }

        float pdf =
            dpdf * diffuseWeight
            + spdf * specularWeight
            + tpdf * transmissionWeight
            + cpdf * clearcoatWeight;

        // retrieve specular rays for the shadows flag
        specularPdf = spdf * specularWeight + cpdf * clearcoatWeight;

        return pdf;

    }

    float bsdfResult( vec3 worldWo, vec3 worldWi, SurfaceRecord surf, inout vec3 color ) {

        if ( surf.volumeParticle ) {

            color = surf.color / ( 4.0 * PI );
            return 1.0 / ( 4.0 * PI );

        }

        vec3 wo = normalize( surf.normalInvBasis * worldWo );
        vec3 wi = normalize( surf.normalInvBasis * worldWi );

        vec3 clearcoatWo = normalize( surf.clearcoatInvBasis * worldWo );
        vec3 clearcoatWi = normalize( surf.clearcoatInvBasis * worldWi );

        vec3 wh = getHalfVector( wo, wi, surf.eta );
        float diffuseWeight;
        float specularWeight;
        float transmissionWeight;
        float clearcoatWeight;
        getLobeWeights( wo, wi, wh, clearcoatWo, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight );

        float specularPdf;
        return bsdfEval( wo, clearcoatWo, wi, clearcoatWi, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight, specularPdf, color );

    }

    ScatterRecord bsdfSample( vec3 worldWo, SurfaceRecord surf ) {

        if ( surf.volumeParticle ) {

            ScatterRecord sampleRec;
            sampleRec.specularPdf = 0.0;
            sampleRec.pdf = 1.0 / ( 4.0 * PI );
            sampleRec.direction = sampleSphere( rand2( 16 ) );
            sampleRec.color = surf.color / ( 4.0 * PI );
            return sampleRec;

        }

        vec3 wo = normalize( surf.normalInvBasis * worldWo );
        vec3 clearcoatWo = normalize( surf.clearcoatInvBasis * worldWo );
        mat3 normalBasis = surf.normalBasis;
        mat3 invBasis = surf.normalInvBasis;
        mat3 clearcoatNormalBasis = surf.clearcoatBasis;
        mat3 clearcoatInvBasis = surf.clearcoatInvBasis;

        float diffuseWeight;
        float specularWeight;
        float transmissionWeight;
        float clearcoatWeight;
        // using normal and basically-reflected ray since we don't have proper half vector here
        getLobeWeights( wo, wo, vec3( 0, 0, 1 ), clearcoatWo, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight );

        float pdf[4];
        pdf[0] = diffuseWeight;
        pdf[1] = specularWeight;
        pdf[2] = transmissionWeight;
        pdf[3] = clearcoatWeight;

        float cdf[4];
        cdf[0] = pdf[0];
        cdf[1] = pdf[1] + cdf[0];
        cdf[2] = pdf[2] + cdf[1];
        cdf[3] = pdf[3] + cdf[2];

        if( cdf[3] != 0.0 ) {

            float invMaxCdf = 1.0 / cdf[3];
            cdf[0] *= invMaxCdf;
            cdf[1] *= invMaxCdf;
            cdf[2] *= invMaxCdf;
            cdf[3] *= invMaxCdf;

        } else {

            cdf[0] = 1.0;
            cdf[1] = 0.0;
            cdf[2] = 0.0;
            cdf[3] = 0.0;

        }

        vec3 wi = vec3( 0.0, 0.0, 1.0 );
        vec3 clearcoatWi = vec3( 0.0, 0.0, 1.0 );

        float r = rand( 15 );
        if ( r <= cdf[0] ) { // diffuse

            wi = diffuseDirection( wo, surf );
            clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

        } else if ( r <= cdf[1] ) { // specular

            wi = specularDirection( wo, surf );
            clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

        } else if ( r <= cdf[2] ) { // transmission / refraction

            wi = transmissionDirection( wo, surf );
            clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

        } else { // clearcoat

            clearcoatWi = clearcoatDirection( clearcoatWo, surf );
            wi = normalize( invBasis * normalize( clearcoatNormalBasis * clearcoatWi ) );

        }

        ScatterRecord result = ScatterRecord( 0.0, 0.0, vec3( 0.0 ), vec3( 0.0 ) );
        result.pdf = bsdfEval( wo, clearcoatWo, wi, clearcoatWi, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight, result.specularPdf, result.color );
        result.direction = normalize( surf.normalBasis * wi );

        return result;

    }

`;var Rn=`

    // returns the hit distance given the material density
    float intersectFogVolume( Material material, float u ) {

        // https://raytracing.github.io/books/RayTracingTheNextWeek.html#volumes/constantdensitymediums
        return material.opacity == 0.0 ? INFINITY : ( - 1.0 / material.opacity ) * log( u );

    }

    ScatterRecord sampleFogVolume( SurfaceRecord surf, vec2 uv ) {

        ScatterRecord sampleRec;
        sampleRec.specularPdf = 0.0;
        sampleRec.pdf = 1.0 / ( 2.0 * PI );
        sampleRec.direction = sampleSphere( uv );
        sampleRec.color = surf.color;
        return sampleRec;

    }

`;var Pn=`

    // The GGX functions provide sampling and distribution information for normals as output so
    // in order to get probability of scatter direction the half vector must be computed and provided.
    // [0] https://www.cs.cornell.edu/~srm/publications/EGSR07-btdf.pdf
    // [1] https://hal.archives-ouvertes.fr/hal-01509746/document
    // [2] http://jcgt.org/published/0007/04/01/
    // [4] http://jcgt.org/published/0003/02/03/

    // trowbridge-reitz === GGX === GTR

    vec3 ggxDirection( vec3 incidentDir, vec2 roughness, vec2 uv ) {

        // TODO: try GGXVNDF implementation from reference [2], here. Needs to update ggxDistribution
        // function below, as well

        // Implementation from reference [1]
        // stretch view
        vec3 V = normalize( vec3( roughness * incidentDir.xy, incidentDir.z ) );

        // orthonormal basis
        vec3 T1 = ( V.z < 0.9999 ) ? normalize( cross( V, vec3( 0.0, 0.0, 1.0 ) ) ) : vec3( 1.0, 0.0, 0.0 );
        vec3 T2 = cross( T1, V );

        // sample point with polar coordinates (r, phi)
        float a = 1.0 / ( 1.0 + V.z );
        float r = sqrt( uv.x );
        float phi = ( uv.y < a ) ? uv.y / a * PI : PI + ( uv.y - a ) / ( 1.0 - a ) * PI;
        float P1 = r * cos( phi );
        float P2 = r * sin( phi ) * ( ( uv.y < a ) ? 1.0 : V.z );

        // compute normal
        vec3 N = P1 * T1 + P2 * T2 + V * sqrt( max( 0.0, 1.0 - P1 * P1 - P2 * P2 ) );

        // unstretch
        N = normalize( vec3( roughness * N.xy, max( 0.0, N.z ) ) );

        return N;

    }

    // Below are PDF and related functions for use in a Monte Carlo path tracer
    // as specified in Appendix B of the following paper
    // See equation (34) from reference [0]
    float ggxLamda( float theta, float roughness ) {

        float tanTheta = tan( theta );
        float tanTheta2 = tanTheta * tanTheta;
        float alpha2 = roughness * roughness;

        float numerator = - 1.0 + sqrt( 1.0 + alpha2 * tanTheta2 );
        return numerator / 2.0;

    }

    // See equation (34) from reference [0]
    float ggxShadowMaskG1( float theta, float roughness ) {

        return 1.0 / ( 1.0 + ggxLamda( theta, roughness ) );

    }

    // See equation (125) from reference [4]
    float ggxShadowMaskG2( vec3 wi, vec3 wo, float roughness ) {

        float incidentTheta = acos( wi.z );
        float scatterTheta = acos( wo.z );
        return 1.0 / ( 1.0 + ggxLamda( incidentTheta, roughness ) + ggxLamda( scatterTheta, roughness ) );

    }

    // See equation (33) from reference [0]
    float ggxDistribution( vec3 halfVector, float roughness ) {

        float a2 = roughness * roughness;
        a2 = max( EPSILON, a2 );
        float cosTheta = halfVector.z;
        float cosTheta4 = pow( cosTheta, 4.0 );

        if ( cosTheta == 0.0 ) return 0.0;

        float theta = acosSafe( halfVector.z );
        float tanTheta = tan( theta );
        float tanTheta2 = pow( tanTheta, 2.0 );

        float denom = PI * cosTheta4 * pow( a2 + tanTheta2, 2.0 );
        return ( a2 / denom );

    }

    // See equation (3) from reference [2]
    float ggxPDF( vec3 wi, vec3 halfVector, float roughness ) {

        float incidentTheta = acos( wi.z );
        float D = ggxDistribution( halfVector, roughness );
        float G1 = ggxShadowMaskG1( incidentTheta, roughness );

        return D * G1 * max( 0.0, dot( wi, halfVector ) ) / wi.z;

    }

`;var Fn=`

    // XYZ to sRGB color space
    const mat3 XYZ_TO_REC709 = mat3(
        3.2404542, -0.9692660,  0.0556434,
        -1.5371385,  1.8760108, -0.2040259,
        -0.4985314,  0.0415560,  1.0572252
    );

    vec3 fresnel0ToIor( vec3 fresnel0 ) {

        vec3 sqrtF0 = sqrt( fresnel0 );
        return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );

    }

    // Conversion FO/IOR
    vec3 iorToFresnel0( vec3 transmittedIor, float incidentIor ) {

        return square( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );

    }

    // ior is a value between 1.0 and 3.0. 1.0 is air interface
    float iorToFresnel0( float transmittedIor, float incidentIor ) {

        return square( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ) );

    }

    // Fresnel equations for dielectric/dielectric interfaces. See https://belcour.github.io/blog/research/2017/05/01/brdf-thin-film.html
    vec3 evalSensitivity( float OPD, vec3 shift ) {

        float phase = 2.0 * PI * OPD * 1.0e-9;

        vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
        vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
        vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );

        vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - square( phase ) * var );
        xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * square( phase ) );
        xyz /= 1.0685e-7;

        vec3 srgb = XYZ_TO_REC709 * xyz;
        return srgb;

    }

    // See Section 4. Analytic Spectral Integration, A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence, https://hal.archives-ouvertes.fr/hal-01518344/document
    vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {

        vec3 I;

        // Force iridescenceIor -> outsideIOR when thinFilmThickness -> 0.0
        float iridescenceIor = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );

        // Evaluate the cosTheta on the base layer (Snell law)
        float sinTheta2Sq = square( outsideIOR / iridescenceIor ) * ( 1.0 - square( cosTheta1 ) );

        // Handle TIR:
        float cosTheta2Sq = 1.0 - sinTheta2Sq;
        if ( cosTheta2Sq < 0.0 ) {

            return vec3( 1.0 );

        }

        float cosTheta2 = sqrt( cosTheta2Sq );

        // First interface
        float R0 = iorToFresnel0( iridescenceIor, outsideIOR );
        float R12 = schlickFresnel( cosTheta1, R0 );
        float R21 = R12;
        float T121 = 1.0 - R12;
        float phi12 = 0.0;
        if ( iridescenceIor < outsideIOR ) {

            phi12 = PI;

        }

        float phi21 = PI - phi12;

        // Second interface
        vec3 baseIOR = fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) ); // guard against 1.0
        vec3 R1 = iorToFresnel0( baseIOR, iridescenceIor );
        vec3 R23 = schlickFresnel( cosTheta2, R1 );
        vec3 phi23 = vec3( 0.0 );
        if ( baseIOR[0] < iridescenceIor ) {

            phi23[ 0 ] = PI;

        }

        if ( baseIOR[1] < iridescenceIor ) {

            phi23[ 1 ] = PI;

        }

        if ( baseIOR[2] < iridescenceIor ) {

            phi23[ 2 ] = PI;

        }

        // Phase shift
        float OPD = 2.0 * iridescenceIor * thinFilmThickness * cosTheta2;
        vec3 phi = vec3( phi21 ) + phi23;

        // Compound terms
        vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
        vec3 r123 = sqrt( R123 );
        vec3 Rs = square( T121 ) * R23 / ( vec3( 1.0 ) - R123 );

        // Reflectance term for m = 0 (DC term amplitude)
        vec3 C0 = R12 + Rs;
        I = C0;

        // Reflectance term for m > 0 (pairs of diracs)
        vec3 Cm = Rs - T121;
        for ( int m = 1; m <= 2; ++ m ) {

            Cm *= r123;
            vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
            I += Cm * Sm;

        }

        // Since out of gamut colors might be produced, negative color values are clamped to 0.
        return max( I, vec3( 0.0 ) );

    }

`;var Mn=`

    // See equation (2) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
    float velvetD( float cosThetaH, float roughness ) {

        float alpha = max( roughness, 0.07 );
        alpha = alpha * alpha;

        float invAlpha = 1.0 / alpha;

        float sqrCosThetaH = cosThetaH * cosThetaH;
        float sinThetaH = max( 1.0 - sqrCosThetaH, 0.001 );

        return ( 2.0 + invAlpha ) * pow( sinThetaH, 0.5 * invAlpha ) / ( 2.0 * PI );

    }

    float velvetParamsInterpolate( int i, float oneMinusAlphaSquared ) {

        const float p0[5] = float[5]( 25.3245, 3.32435, 0.16801, -1.27393, -4.85967 );
        const float p1[5] = float[5]( 21.5473, 3.82987, 0.19823, -1.97760, -4.32054 );

        return mix( p1[i], p0[i], oneMinusAlphaSquared );

    }

    float velvetL( float x, float alpha ) {

        float oneMinusAlpha = 1.0 - alpha;
        float oneMinusAlphaSquared = oneMinusAlpha * oneMinusAlpha;

        float a = velvetParamsInterpolate( 0, oneMinusAlphaSquared );
        float b = velvetParamsInterpolate( 1, oneMinusAlphaSquared );
        float c = velvetParamsInterpolate( 2, oneMinusAlphaSquared );
        float d = velvetParamsInterpolate( 3, oneMinusAlphaSquared );
        float e = velvetParamsInterpolate( 4, oneMinusAlphaSquared );

        return a / ( 1.0 + b * pow( abs( x ), c ) ) + d * x + e;

    }

    // See equation (3) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
    float velvetLambda( float cosTheta, float alpha ) {

        return abs( cosTheta ) < 0.5 ? exp( velvetL( cosTheta, alpha ) ) : exp( 2.0 * velvetL( 0.5, alpha ) - velvetL( 1.0 - cosTheta, alpha ) );

    }

    // See Section 3, Shadowing Term, in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
    float velvetG( float cosThetaO, float cosThetaI, float roughness ) {

        float alpha = max( roughness, 0.07 );
        alpha = alpha * alpha;

        return 1.0 / ( 1.0 + velvetLambda( cosThetaO, alpha ) + velvetLambda( cosThetaI, alpha ) );

    }

    float directionalAlbedoSheen( float cosTheta, float alpha ) {

        cosTheta = saturate( cosTheta );

        float c = 1.0 - cosTheta;
        float c3 = c * c * c;

        return 0.65584461 * c3 + 1.0 / ( 4.16526551 + exp( -7.97291361 * sqrt( alpha ) + 6.33516894 ) );

    }

    float sheenAlbedoScaling( vec3 wo, vec3 wi, SurfaceRecord surf ) {

        float alpha = max( surf.sheenRoughness, 0.07 );
        alpha = alpha * alpha;

        float maxSheenColor = max( max( surf.sheenColor.r, surf.sheenColor.g ), surf.sheenColor.b );

        float eWo = directionalAlbedoSheen( saturateCos( wo.z ), alpha );
        float eWi = directionalAlbedoSheen( saturateCos( wi.z ), alpha );

        return min( 1.0 - maxSheenColor * eWo, 1.0 - maxSheenColor * eWi );

    }

    // See Section 5, Layering, in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
    float sheenAlbedoScaling( vec3 wo, SurfaceRecord surf ) {

        float alpha = max( surf.sheenRoughness, 0.07 );
        alpha = alpha * alpha;

        float maxSheenColor = max( max( surf.sheenColor.r, surf.sheenColor.g ), surf.sheenColor.b );

        float eWo = directionalAlbedoSheen( saturateCos( wo.z ), alpha );

        return 1.0 - maxSheenColor * eWo;

    }

`;var Cn=`

#ifndef FOG_CHECK_ITERATIONS
#define FOG_CHECK_ITERATIONS 30
#endif

// returns whether the given material is a fog material or not
bool isMaterialFogVolume( sampler2D materials, uint materialIndex ) {

    uint i = materialIndex * uint( MATERIAL_PIXELS );
    vec4 s14 = texelFetch1D( materials, i + 14u );
    return bool( int( s14.b ) & 4 );

}

// returns true if we're within the first fog volume we hit
bool bvhIntersectFogVolumeHit(
    vec3 rayOrigin, vec3 rayDirection,
    usampler2D materialIndexAttribute, sampler2D materials,
    inout Material material
) {

    material.fogVolume = false;

    for ( int i = 0; i < FOG_CHECK_ITERATIONS; i ++ ) {

        // find nearest hit
        uvec4 faceIndices = uvec4( 0u );
        vec3 faceNormal = vec3( 0.0, 0.0, 1.0 );
        vec3 barycoord = vec3( 0.0 );
        float side = 1.0;
        float dist = 0.0;
        bool hit = bvhIntersectFirstHit( bvh, rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist );
        if ( hit ) {

            // if it's a fog volume return whether we hit the front or back face
            uint materialIndex = uTexelFetch1D( materialIndexAttribute, faceIndices.x ).r;
            if ( isMaterialFogVolume( materials, materialIndex ) ) {

                material = readMaterialInfo( materials, materialIndex );
                return side == - 1.0;

            } else {

                // move the ray forward
                rayOrigin = stepRayOrigin( rayOrigin, rayDirection, - faceNormal, dist );

            }

        } else {

            return false;

        }

    }

    return false;

}

`;var Dn=`

    // step through multiple surface hits and accumulate color attenuation based on transmissive surfaces
    // returns true if a solid surface was hit
    bool attenuateHit(
        RenderState state,
        Ray ray, float rayDist,
        out vec3 color
    ) {

        // store the original bounce index so we can reset it after
        uint originalBounceIndex = sobolBounceIndex;

        int traversals = state.traversals;
        int transmissiveTraversals = state.transmissiveTraversals;
        bool isShadowRay = state.isShadowRay;
        Material fogMaterial = state.fogMaterial;

        vec3 startPoint = ray.origin;

        // hit results
        SurfaceHit surfaceHit;

        color = vec3( 1.0 );

        bool result = true;
        for ( int i = 0; i < traversals; i ++ ) {

            sobolBounceIndex ++;

            int hitType = traceScene( ray, fogMaterial, surfaceHit );

            if ( hitType == FOG_HIT ) {

                result = true;
                break;

            } else if ( hitType == SURFACE_HIT ) {

                float totalDist = distance( startPoint, ray.origin + ray.direction * surfaceHit.dist );
                if ( totalDist > rayDist ) {

                    result = false;
                    break;

                }

                // TODO: attenuate the contribution based on the PDF of the resulting ray including refraction values
                // Should be able to work using the material BSDF functions which will take into account specularity, etc.
                // TODO: should we account for emissive surfaces here?

                uint materialIndex = uTexelFetch1D( materialIndexAttribute, surfaceHit.faceIndices.x ).r;
                Material material = readMaterialInfo( materials, materialIndex );

                // adjust the ray to the new surface
                bool isEntering = surfaceHit.side == 1.0;
                ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );

                #if FEATURE_FOG

                if ( material.fogVolume ) {

                    fogMaterial = material;
                    fogMaterial.fogVolume = surfaceHit.side == 1.0;
                    i -= sign( transmissiveTraversals );
                    transmissiveTraversals --;
                    continue;

                }

                #endif

                if ( ! material.castShadow && isShadowRay ) {

                    continue;

                }

                vec2 uv = textureSampleBarycoord( attributesArray, ATTR_UV, surfaceHit.barycoord, surfaceHit.faceIndices.xyz ).xy;
                vec4 vertexColor = textureSampleBarycoord( attributesArray, ATTR_COLOR, surfaceHit.barycoord, surfaceHit.faceIndices.xyz );

                // albedo
                vec4 albedo = vec4( material.color, material.opacity );
                if ( material.map != - 1 ) {

                    vec3 uvPrime = material.mapTransform * vec3( uv, 1 );
                    albedo *= texture2D( textures, vec3( uvPrime.xy, material.map ) );

                }

                if ( material.vertexColors ) {

                    albedo *= vertexColor;

                }

                // alphaMap
                if ( material.alphaMap != - 1 ) {

                    vec3 uvPrime = material.alphaMapTransform * vec3( uv, 1 );
                    albedo.a *= texture2D( textures, vec3( uvPrime.xy, material.alphaMap ) ).x;

                }

                // transmission
                float transmission = material.transmission;
                if ( material.transmissionMap != - 1 ) {

                    vec3 uvPrime = material.transmissionMapTransform * vec3( uv, 1 );
                    transmission *= texture2D( textures, vec3( uvPrime.xy, material.transmissionMap ) ).r;

                }

                // metalness
                float metalness = material.metalness;
                if ( material.metalnessMap != - 1 ) {

                    vec3 uvPrime = material.metalnessMapTransform * vec3( uv, 1 );
                    metalness *= texture2D( textures, vec3( uvPrime.xy, material.metalnessMap ) ).b;

                }

                float alphaTest = material.alphaTest;
                bool useAlphaTest = alphaTest != 0.0;
                float transmissionFactor = ( 1.0 - metalness ) * transmission;
                bool opacitySkip = material.transparent && ! useAlphaTest && albedo.a < rand( 10 );
                if (
                    transmissionFactor < rand( 9 ) && ! (
                        // material sidedness
                        material.side != 0.0 && surfaceHit.side == material.side

                        // alpha test
                        || useAlphaTest && albedo.a < alphaTest

                        // opacity
                        || opacitySkip
                    )
                ) {

                    result = true;
                    break;

                }

                if ( opacitySkip && transmissionFactor == 0.0 &&
                    ! ( material.side != 0.0 && surfaceHit.side == material.side ) ) {
                    color *= material.attenuationColor;
                }

                if ( surfaceHit.side == 1.0 && isEntering ) {

                    // only attenuate by surface color on the way in
                    color *= mix( vec3( 1.0 ), albedo.rgb, transmissionFactor );

                } else if ( surfaceHit.side == - 1.0 ) {

                    // attenuate by medium once we hit the opposite side of the model
                    color *= transmissionAttenuation( surfaceHit.dist, material.attenuationColor, material.attenuationDistance );

                }

                bool isTransmissiveRay = dot( ray.direction, surfaceHit.faceNormal * surfaceHit.side ) < 0.0;
                if ( ( isTransmissiveRay || isEntering ) && transmissiveTraversals > 0 ) {

                    i -= sign( transmissiveTraversals );
                    transmissiveTraversals --;

                }

            } else {

                result = false;
                break;

            }

        }

        // reset the bounce index
        sobolBounceIndex = originalBounceIndex;
        return result;

    }

`;var Bn=`

    vec3 ndcToRayOrigin( vec2 coord ) {

        vec4 rayOrigin4 = cameraWorldMatrix * invProjectionMatrix * vec4( coord, - 1.0, 1.0 );
        return rayOrigin4.xyz / rayOrigin4.w;
    }

    Ray getCameraRay() {

        vec2 ssd = vec2( 1.0 ) / resolution;

        // Jitter the camera ray by finding a uv coordinate at a random sample
        // around this pixel's UV coordinate for AA
        vec2 ruv = rand2( 0 );
        vec2 jitteredUv = vUv + vec2( tentFilter( ruv.x ) * ssd.x, tentFilter( ruv.y ) * ssd.y );
        Ray ray;

        #if CAMERA_TYPE == 2

            // Equirectangular projection
            vec4 rayDirection4 = vec4( equirectUvToDirection( jitteredUv ), 0.0 );
            vec4 rayOrigin4 = vec4( 0.0, 0.0, 0.0, 1.0 );

            rayDirection4 = cameraWorldMatrix * rayDirection4;
            rayOrigin4 = cameraWorldMatrix * rayOrigin4;

            ray.direction = normalize( rayDirection4.xyz );
            ray.origin = rayOrigin4.xyz / rayOrigin4.w;

        #else

            // get [- 1, 1] normalized device coordinates
            vec2 ndc = 2.0 * jitteredUv - vec2( 1.0 );
            ray.origin = ndcToRayOrigin( ndc );

            #if CAMERA_TYPE == 1

                // Orthographic projection
                ray.direction = ( cameraWorldMatrix * vec4( 0.0, 0.0, - 1.0, 0.0 ) ).xyz;
                ray.direction = normalize( ray.direction );

            #else

                // Perspective projection
                ray.direction = normalize( mat3( cameraWorldMatrix ) * ( invProjectionMatrix * vec4( ndc, 0.0, 1.0 ) ).xyz );

            #endif

        #endif

        #if FEATURE_DOF
        {

            // depth of field
            vec3 focalPoint = ray.origin + normalize( ray.direction ) * physicalCamera.focusDistance;

            // get the aperture sample
            // if blades === 0 then we assume a circle
            vec3 shapeUVW= rand3( 1 );
            int blades = physicalCamera.apertureBlades;
            float anamorphicRatio = physicalCamera.anamorphicRatio;
            vec2 apertureSample = sampleAperture( blades, shapeUVW );
            apertureSample *= physicalCamera.bokehSize * 0.5 * 1e-3;

            // rotate the aperture shape
            apertureSample =
                rotateVector( apertureSample, physicalCamera.apertureRotation ) *
                saturate( vec2( anamorphicRatio, 1.0 / anamorphicRatio ) );

            // create the new ray
            ray.origin += ( cameraWorldMatrix * vec4( apertureSample, 0.0, 0.0 ) ).xyz;
            ray.direction = focalPoint - ray.origin;

        }
        #endif

        ray.direction = normalize( ray.direction );

        return ray;

    }

`;var En=`

    vec3 directLightContribution( vec3 worldWo, SurfaceRecord surf, RenderState state, vec3 rayOrigin ) {

        vec3 result = vec3( 0.0 );

        // uniformly pick a light or environment map
        if( lightsDenom != 0.0 && rand( 5 ) < float( lights.count ) / lightsDenom ) {

            // sample a light or environment
            LightRecord lightRec = randomLightSample( lights.tex, iesProfiles, lights.count, rayOrigin, rand3( 6 ) );

            bool isSampleBelowSurface = ! surf.volumeParticle && dot( surf.faceNormal, lightRec.direction ) < 0.0;
            if ( isSampleBelowSurface ) {

                lightRec.pdf = 0.0;

            }

            // check if a ray could even reach the light area
            Ray lightRay;
            lightRay.origin = rayOrigin;
            lightRay.direction = lightRec.direction;
            vec3 attenuatedColor;
            if (
                lightRec.pdf > 0.0 &&
                isDirectionValid( lightRec.direction, surf.normal, surf.faceNormal ) &&
                ! attenuateHit( state, lightRay, lightRec.dist, attenuatedColor )
            ) {

                // get the material pdf
                vec3 sampleColor;
                float lightMaterialPdf = bsdfResult( worldWo, lightRec.direction, surf, sampleColor );
                bool isValidSampleColor = all( greaterThanEqual( sampleColor, vec3( 0.0 ) ) );
                if ( lightMaterialPdf > 0.0 && isValidSampleColor ) {

                    // weight the direct light contribution
                    float lightPdf = lightRec.pdf / lightsDenom;
                    float misWeight = lightRec.type == SPOT_LIGHT_TYPE || lightRec.type == DIR_LIGHT_TYPE || lightRec.type == POINT_LIGHT_TYPE ? 1.0 : misHeuristic( lightPdf, lightMaterialPdf );
                    result = attenuatedColor * lightRec.emission * state.throughputColor * sampleColor * misWeight / lightPdf;

                }

            }

        } else if ( envMapInfo.totalSum != 0.0 && environmentIntensity != 0.0 ) {

            // find a sample in the environment map to include in the contribution
            vec3 envColor, envDirection;
            float envPdf = sampleEquirectProbability( rand2( 7 ), envColor, envDirection );
            envDirection = invEnvRotation3x3 * envDirection;

            // this env sampling is not set up for transmissive sampling and yields overly bright
            // results so we ignore the sample in this case.
            // TODO: this should be improved but how? The env samples could traverse a few layers?
            bool isSampleBelowSurface = ! surf.volumeParticle && dot( surf.faceNormal, envDirection ) < 0.0;
            if ( isSampleBelowSurface ) {

                envPdf = 0.0;

            }

            // check if a ray could even reach the surface
            Ray envRay;
            envRay.origin = rayOrigin;
            envRay.direction = envDirection;
            vec3 attenuatedColor;
            if (
                envPdf > 0.0 &&
                isDirectionValid( envDirection, surf.normal, surf.faceNormal ) &&
                ! attenuateHit( state, envRay, INFINITY, attenuatedColor )
            ) {

                // get the material pdf
                vec3 sampleColor;
                float envMaterialPdf = bsdfResult( worldWo, envDirection, surf, sampleColor );
                bool isValidSampleColor = all( greaterThanEqual( sampleColor, vec3( 0.0 ) ) );
                if ( envMaterialPdf > 0.0 && isValidSampleColor ) {

                    // weight the direct light contribution
                    envPdf /= lightsDenom;
                    float misWeight = misHeuristic( envPdf, envMaterialPdf );
                    result = attenuatedColor * environmentIntensity * envColor * state.throughputColor * sampleColor * misWeight / envPdf;

                }

            }

        }

        // Function changed to have a single return statement to potentially help with crashes on Mac OS.
        // See issue #470
        return result;

    }

`;var Ln=`

    #define SKIP_SURFACE 0
    #define HIT_SURFACE 1
    int getSurfaceRecord(
        Material material, SurfaceHit surfaceHit, sampler2DArray attributesArray,
        float accumulatedRoughness,
        inout SurfaceRecord surf
    ) {

        if ( material.fogVolume ) {

            vec3 normal = vec3( 0, 0, 1 );

            SurfaceRecord fogSurface = initSurfaceRecord();
            fogSurface.volumeParticle = true;
            fogSurface.color = material.color;
            fogSurface.emission = material.emissiveIntensity * material.emissive;
            fogSurface.normal = normal;
            fogSurface.faceNormal = normal;
            fogSurface.clearcoatNormal = normal;

            surf = fogSurface;
            return HIT_SURFACE;

        }

        // uv coord for textures
        vec2 uv = textureSampleBarycoord( attributesArray, ATTR_UV, surfaceHit.barycoord, surfaceHit.faceIndices.xyz ).xy;
        vec4 vertexColor = textureSampleBarycoord( attributesArray, ATTR_COLOR, surfaceHit.barycoord, surfaceHit.faceIndices.xyz );

        // albedo
        vec4 albedo = vec4( material.color, material.opacity );
        if ( material.map != - 1 ) {

            vec3 uvPrime = material.mapTransform * vec3( uv, 1 );
            albedo *= texture2D( textures, vec3( uvPrime.xy, material.map ) );

        }

        if ( material.vertexColors ) {

            albedo *= vertexColor;

        }

        // alphaMap
        if ( material.alphaMap != - 1 ) {

            vec3 uvPrime = material.alphaMapTransform * vec3( uv, 1 );
            albedo.a *= texture2D( textures, vec3( uvPrime.xy, material.alphaMap ) ).x;

        }

        // possibly skip this sample if it's transparent, alpha test is enabled, or we hit the wrong material side
        // and it's single sided.
        // - alpha test is disabled when it === 0
        // - the material sidedness test is complicated because we want light to pass through the back side but still
        // be able to see the front side. This boolean checks if the side we hit is the front side on the first ray
        // and we're rendering the other then we skip it. Do the opposite on subsequent bounces to get incoming light.
        float alphaTest = material.alphaTest;
        bool useAlphaTest = alphaTest != 0.0;
        if (
            // material sidedness
            material.side != 0.0 && surfaceHit.side != material.side

            // alpha test
            || useAlphaTest && albedo.a < alphaTest

            // opacity
            || material.transparent && ! useAlphaTest && albedo.a < rand( 3 )
        ) {

            surf.color = vec3( 1.0 );
            if ( material.transparent && ! useAlphaTest && albedo.a < rand( 3 ) &&
                ! ( material.side != 0.0 && surfaceHit.side != material.side ) ) {
                surf.color = material.attenuationColor;
            }

            return SKIP_SURFACE;

        }

        // fetch the interpolated smooth normal
        vec3 normal = normalize( textureSampleBarycoord(
            attributesArray,
            ATTR_NORMAL,
            surfaceHit.barycoord,
            surfaceHit.faceIndices.xyz
        ).xyz );

        // roughness
        float roughness = material.roughness;
        if ( material.roughnessMap != - 1 ) {

            vec3 uvPrime = material.roughnessMapTransform * vec3( uv, 1 );
            roughness *= texture2D( textures, vec3( uvPrime.xy, material.roughnessMap ) ).g;

        }

        // metalness
        float metalness = material.metalness;
        if ( material.metalnessMap != - 1 ) {

            vec3 uvPrime = material.metalnessMapTransform * vec3( uv, 1 );
            metalness *= texture2D( textures, vec3( uvPrime.xy, material.metalnessMap ) ).b;

        }

        // emission
        vec3 emission = material.emissiveIntensity * material.emissive;
        if ( material.emissiveMap != - 1 ) {

            vec3 uvPrime = material.emissiveMapTransform * vec3( uv, 1 );
            emission *= texture2D( textures, vec3( uvPrime.xy, material.emissiveMap ) ).xyz;

        }

        // transmission
        float transmission = material.transmission;
        if ( material.transmissionMap != - 1 ) {

            vec3 uvPrime = material.transmissionMapTransform * vec3( uv, 1 );
            transmission *= texture2D( textures, vec3( uvPrime.xy, material.transmissionMap ) ).r;

        }

        // normal
        if ( material.flatShading ) {

            // if we're rendering a flat shaded object then use the face normals - the face normal
            // is provided based on the side the ray hits the mesh so flip it to align with the
            // interpolated vertex normals.
            normal = surfaceHit.faceNormal * surfaceHit.side;

        }

        vec3 baseNormal = normal;
        if ( material.normalMap != - 1 ) {

            vec4 tangentSample = textureSampleBarycoord(
                attributesArray,
                ATTR_TANGENT,
                surfaceHit.barycoord,
                surfaceHit.faceIndices.xyz
            );

            // some provided tangents can be malformed (0, 0, 0) causing the normal to be degenerate
            // resulting in NaNs and slow path tracing.
            if ( length( tangentSample.xyz ) > 0.0 ) {

                vec3 tangent = normalize( tangentSample.xyz );
                vec3 bitangent = normalize( cross( normal, tangent ) * tangentSample.w );
                mat3 vTBN = mat3( tangent, bitangent, normal );

                vec3 uvPrime = material.normalMapTransform * vec3( uv, 1 );
                vec3 texNormal = texture2D( textures, vec3( uvPrime.xy, material.normalMap ) ).xyz * 2.0 - 1.0;
                texNormal.xy *= material.normalScale;
                normal = vTBN * texNormal;

            }

        }

        normal *= surfaceHit.side;

        // clearcoat
        float clearcoat = material.clearcoat;
        if ( material.clearcoatMap != - 1 ) {

            vec3 uvPrime = material.clearcoatMapTransform * vec3( uv, 1 );
            clearcoat *= texture2D( textures, vec3( uvPrime.xy, material.clearcoatMap ) ).r;

        }

        // clearcoatRoughness
        float clearcoatRoughness = material.clearcoatRoughness;
        if ( material.clearcoatRoughnessMap != - 1 ) {

            vec3 uvPrime = material.clearcoatRoughnessMapTransform * vec3( uv, 1 );
            clearcoatRoughness *= texture2D( textures, vec3( uvPrime.xy, material.clearcoatRoughnessMap ) ).g;

        }

        // clearcoatNormal
        vec3 clearcoatNormal = baseNormal;
        if ( material.clearcoatNormalMap != - 1 ) {

            vec4 tangentSample = textureSampleBarycoord(
                attributesArray,
                ATTR_TANGENT,
                surfaceHit.barycoord,
                surfaceHit.faceIndices.xyz
            );

            // some provided tangents can be malformed (0, 0, 0) causing the normal to be degenerate
            // resulting in NaNs and slow path tracing.
            if ( length( tangentSample.xyz ) > 0.0 ) {

                vec3 tangent = normalize( tangentSample.xyz );
                vec3 bitangent = normalize( cross( clearcoatNormal, tangent ) * tangentSample.w );
                mat3 vTBN = mat3( tangent, bitangent, clearcoatNormal );

                vec3 uvPrime = material.clearcoatNormalMapTransform * vec3( uv, 1 );
                vec3 texNormal = texture2D( textures, vec3( uvPrime.xy, material.clearcoatNormalMap ) ).xyz * 2.0 - 1.0;
                texNormal.xy *= material.clearcoatNormalScale;
                clearcoatNormal = vTBN * texNormal;

            }

        }

        clearcoatNormal *= surfaceHit.side;

        // sheenColor
        vec3 sheenColor = material.sheenColor;
        if ( material.sheenColorMap != - 1 ) {

            vec3 uvPrime = material.sheenColorMapTransform * vec3( uv, 1 );
            sheenColor *= texture2D( textures, vec3( uvPrime.xy, material.sheenColorMap ) ).rgb;

        }

        // sheenRoughness
        float sheenRoughness = material.sheenRoughness;
        if ( material.sheenRoughnessMap != - 1 ) {

            vec3 uvPrime = material.sheenRoughnessMapTransform * vec3( uv, 1 );
            sheenRoughness *= texture2D( textures, vec3( uvPrime.xy, material.sheenRoughnessMap ) ).a;

        }

        // iridescence
        float iridescence = material.iridescence;
        if ( material.iridescenceMap != - 1 ) {

            vec3 uvPrime = material.iridescenceMapTransform * vec3( uv, 1 );
            iridescence *= texture2D( textures, vec3( uvPrime.xy, material.iridescenceMap ) ).r;

        }

        // iridescence thickness
        float iridescenceThickness = material.iridescenceThicknessMaximum;
        if ( material.iridescenceThicknessMap != - 1 ) {

            vec3 uvPrime = material.iridescenceThicknessMapTransform * vec3( uv, 1 );
            float iridescenceThicknessSampled = texture2D( textures, vec3( uvPrime.xy, material.iridescenceThicknessMap ) ).g;
            iridescenceThickness = mix( material.iridescenceThicknessMinimum, material.iridescenceThicknessMaximum, iridescenceThicknessSampled );

        }

        iridescence = iridescenceThickness == 0.0 ? 0.0 : iridescence;

        // specular color
        vec3 specularColor = material.specularColor;
        if ( material.specularColorMap != - 1 ) {

            vec3 uvPrime = material.specularColorMapTransform * vec3( uv, 1 );
            specularColor *= texture2D( textures, vec3( uvPrime.xy, material.specularColorMap ) ).rgb;

        }

        // specular intensity
        float specularIntensity = material.specularIntensity;
        if ( material.specularIntensityMap != - 1 ) {

            vec3 uvPrime = material.specularIntensityMapTransform * vec3( uv, 1 );
            specularIntensity *= texture2D( textures, vec3( uvPrime.xy, material.specularIntensityMap ) ).a;

        }

        surf.volumeParticle = false;

        surf.faceNormal = surfaceHit.faceNormal;
        surf.normal = normal;

        surf.metalness = metalness;
        surf.color = albedo.rgb;
        surf.emission = emission;

        surf.ior = material.ior;
        surf.transmission = transmission;
        surf.thinFilm = material.thinFilm;
        surf.attenuationColor = material.attenuationColor;
        surf.attenuationDistance = material.attenuationDistance;

        surf.clearcoatNormal = clearcoatNormal;
        surf.clearcoat = clearcoat;

        surf.sheen = material.sheen;
        surf.sheenColor = sheenColor;

        surf.iridescence = iridescence;
        surf.iridescenceIor = material.iridescenceIor;
        surf.iridescenceThickness = iridescenceThickness;

        surf.specularColor = specularColor;
        surf.specularIntensity = specularIntensity;

        // apply perceptual roughness factor from gltf. sheen perceptual roughness is
        // applied by its brdf function
        // https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#microfacet-surfaces
        surf.roughness = roughness * roughness;
        surf.clearcoatRoughness = clearcoatRoughness * clearcoatRoughness;
        surf.sheenRoughness = sheenRoughness;

        // frontFace is used to determine transmissive properties and PDF. If no transmission is used
        // then we can just always assume this is a front face.
        surf.frontFace = surfaceHit.side == 1.0 || transmission == 0.0;
        surf.eta = material.thinFilm || surf.frontFace ? 1.0 / material.ior : material.ior;
        surf.f0 = iorRatioToF0( surf.eta );

        // Compute the filtered roughness value to use during specular reflection computations.
        // The accumulated roughness value is scaled by a user setting and a "magic value" of 5.0.
        // If we're exiting something transmissive then scale the factor down significantly so we can retain
        // sharp internal reflections
        surf.filteredRoughness = applyFilteredGlossy( surf.roughness, accumulatedRoughness );
        surf.filteredClearcoatRoughness = applyFilteredGlossy( surf.clearcoatRoughness, accumulatedRoughness );

        // get the normal frames
        surf.normalBasis = getBasisFromNormal( surf.normal );
        surf.normalInvBasis = inverse( surf.normalBasis );

        surf.clearcoatBasis = getBasisFromNormal( surf.clearcoatNormal );
        surf.clearcoatInvBasis = inverse( surf.clearcoatBasis );

        return HIT_SURFACE;

    }
`;var Nn=`

    struct Ray {

        vec3 origin;
        vec3 direction;

    };

    struct SurfaceHit {

        uvec4 faceIndices;
        vec3 barycoord;
        vec3 faceNormal;
        float side;
        float dist;

    };

    struct RenderState {

        bool firstRay;
        bool transmissiveRay;
        bool isShadowRay;
        float accumulatedRoughness;
        int transmissiveTraversals;
        int traversals;
        uint depth;
        vec3 throughputColor;
        Material fogMaterial;

    };

    RenderState initRenderState() {

        RenderState result;
        result.firstRay = true;
        result.transmissiveRay = true;
        result.isShadowRay = false;
        result.accumulatedRoughness = 0.0;
        result.transmissiveTraversals = 0;
        result.traversals = 0;
        result.throughputColor = vec3( 1.0 );
        result.depth = 0u;
        result.fogMaterial.fogVolume = false;
        return result;

    }

`;var zn=`

    #define NO_HIT 0
    #define SURFACE_HIT 1
    #define LIGHT_HIT 2
    #define FOG_HIT 3

    // Passing the global variable 'lights' into this function caused shader program errors.
    // So global variables like 'lights' and 'bvh' were moved out of the function parameters.
    // For more information, refer to: https://github.com/gkjohnson/three-gpu-pathtracer/pull/457
    int traceScene(
        Ray ray, Material fogMaterial, inout SurfaceHit surfaceHit
    ) {

        int result = NO_HIT;
        bool hit = bvhIntersectFirstHit( bvh, ray.origin, ray.direction, surfaceHit.faceIndices, surfaceHit.faceNormal, surfaceHit.barycoord, surfaceHit.side, surfaceHit.dist );

        #if FEATURE_FOG

        if ( fogMaterial.fogVolume ) {

            // offset the distance so we don't run into issues with particles on the same surface
            // as other objects
            float particleDist = intersectFogVolume( fogMaterial, rand( 1 ) );
            if ( particleDist + RAY_OFFSET < surfaceHit.dist ) {

                surfaceHit.side = 1.0;
                surfaceHit.faceNormal = normalize( - ray.direction );
                surfaceHit.dist = particleDist;
                return FOG_HIT;

            }

        }

        #endif

        if ( hit ) {

            result = SURFACE_HIT;

        }

        return result;

    }

`;var yi=class extends re{onBeforeRender(){this.setDefine("FEATURE_DOF",this.physicalCamera.bokehSize===0?0:1),this.setDefine("FEATURE_BACKGROUND_MAP",this.backgroundMap?1:0),this.setDefine("FEATURE_FOG",this.materials.features.isUsed("FOG")?1:0)}constructor(e){super({transparent:!0,depthWrite:!1,defines:{FEATURE_MIS:1,FEATURE_RUSSIAN_ROULETTE:1,FEATURE_DOF:1,FEATURE_BACKGROUND_MAP:0,FEATURE_FOG:1,RANDOM_TYPE:2,CAMERA_TYPE:0,DEBUG_MODE:0,ATTR_NORMAL:0,ATTR_TANGENT:1,ATTR_UV:2,ATTR_COLOR:3,MATERIAL_PIXELS:fi},uniforms:{resolution:{value:new Bc},opacity:{value:1},bounces:{value:10},transmissiveBounces:{value:10},filterGlossyFactor:{value:0},physicalCamera:{value:new ri},cameraWorldMatrix:{value:new xi},invProjectionMatrix:{value:new xi},bvh:{value:new Wt},attributesArray:{value:new ci},materialIndexAttribute:{value:new Ue},materials:{value:new ui},textures:{value:new dt().texture},lights:{value:new si},iesProfiles:{value:new dt(360,180,{type:Dc,wrapS:On,wrapT:On}).texture},environmentIntensity:{value:1},environmentRotation:{value:new xi},envMapInfo:{value:new ni},backgroundBlur:{value:0},backgroundMap:{value:null},backgroundAlpha:{value:1},backgroundIntensity:{value:1},backgroundRotation:{value:new xi},seed:{value:0},sobolTexture:{value:null},stratifiedTexture:{value:new hi},stratifiedOffsetTexture:{value:new gi(64,1)}},vertexShader:`

                varying vec2 vUv;
                void main() {

                    vec4 mvPosition = vec4( position, 1.0 );
                    mvPosition = modelViewMatrix * mvPosition;
                    gl_Position = projectionMatrix * mvPosition;

                    vUv = uv;

                }

            `,fragmentShader:`
                #define RAY_OFFSET 1e-6
                #define INFINITY 1e20

                precision highp isampler2D;
                precision highp usampler2D;
                precision highp sampler2DArray;
                vec4 envMapTexelToLinear( vec4 a ) { return a; }
                #include <common>

                // bvh intersection
                ${ye.common_functions}
                ${ye.bvh_struct_definitions}
                ${ye.bvh_ray_functions}

                // uniform structs
                ${dn}
                ${pn}
                ${hn}
                ${gn}
                ${vn}

                // random
                #if RANDOM_TYPE == 2 	// Stratified List

                    ${An}

                #elif RANDOM_TYPE == 1 	// Sobol

                    ${pr}
                    ${ti}
                    ${Wo}

                    #define rand(v) sobol(v)
                    #define rand2(v) sobol2(v)
                    #define rand3(v) sobol3(v)
                    #define rand4(v) sobol4(v)

                #else 					// PCG

                ${pr}

                    // Using the sobol functions seems to break the the compiler on MacOS
                    // - specifically the "sobolReverseBits" function.
                    uint sobolPixelIndex = 0u;
                    uint sobolPathIndex = 0u;
                    uint sobolBounceIndex = 0u;

                    #define rand(v) pcgRand()
                    #define rand2(v) pcgRand2()
                    #define rand3(v) pcgRand3()
                    #define rand4(v) pcgRand4()

                #endif

                // common
                ${_n}
                ${Tn}
                ${vi}
                ${wn}
                ${Sn}

                // environment
                uniform EquirectHdrInfo envMapInfo;
                uniform mat4 environmentRotation;
                uniform float environmentIntensity;

                // lighting
                uniform sampler2DArray iesProfiles;
                uniform LightsInfo lights;

                // background
                uniform float backgroundBlur;
                uniform float backgroundAlpha;
                #if FEATURE_BACKGROUND_MAP

                uniform sampler2D backgroundMap;
                uniform mat4 backgroundRotation;
                uniform float backgroundIntensity;

                #endif

                // camera
                uniform mat4 cameraWorldMatrix;
                uniform mat4 invProjectionMatrix;
                #if FEATURE_DOF

                uniform PhysicalCamera physicalCamera;

                #endif

                // geometry
                uniform sampler2DArray attributesArray;
                uniform usampler2D materialIndexAttribute;
                uniform sampler2D materials;
                uniform sampler2DArray textures;
                uniform BVH bvh;

                // path tracer
                uniform int bounces;
                uniform int transmissiveBounces;
                uniform float filterGlossyFactor;
                uniform int seed;

                // image
                uniform vec2 resolution;
                uniform float opacity;

                varying vec2 vUv;

                // globals
                mat3 envRotation3x3;
                mat3 invEnvRotation3x3;
                float lightsDenom;

                // sampling
                ${bn}
                ${xn}
                ${yn}

                ${Cn}
                ${Pn}
                ${Mn}
                ${Fn}
                ${Rn}
                ${In}

                float applyFilteredGlossy( float roughness, float accumulatedRoughness ) {

                    return clamp(
                        max(
                            roughness,
                            accumulatedRoughness * filterGlossyFactor * 5.0 ),
                        0.0,
                        1.0
                    );

                }

                vec3 sampleBackground( vec3 direction, vec2 uv ) {

                    vec3 sampleDir = sampleHemisphere( direction, uv ) * 0.5 * backgroundBlur;

                    #if FEATURE_BACKGROUND_MAP

                    sampleDir = normalize( mat3( backgroundRotation ) * direction + sampleDir );
                    return backgroundIntensity * sampleEquirectColor( backgroundMap, sampleDir );

                    #else

                    sampleDir = normalize( envRotation3x3 * direction + sampleDir );
                    return environmentIntensity * sampleEquirectColor( envMapInfo.map, sampleDir );

                    #endif

                }

                ${Nn}
                ${Bn}
                ${zn}
                ${Dn}
                ${En}
                ${Ln}

                void main() {

                    // init
                    rng_initialize( gl_FragCoord.xy, seed );
                    sobolPixelIndex = ( uint( gl_FragCoord.x ) << 16 ) | uint( gl_FragCoord.y );
                    sobolPathIndex = uint( seed );

                    // get camera ray
                    Ray ray = getCameraRay();

                    // inverse environment rotation
                    envRotation3x3 = mat3( environmentRotation );
                    invEnvRotation3x3 = inverse( envRotation3x3 );
                    lightsDenom =
                        ( environmentIntensity == 0.0 || envMapInfo.totalSum == 0.0 ) && lights.count != 0u ?
                            float( lights.count ) :
                            float( lights.count + 1u );

                    // final color
                    gl_FragColor = vec4( 0, 0, 0, 1 );

                    // surface results
                    SurfaceHit surfaceHit;
                    ScatterRecord scatterRec;

                    // path tracing state
                    RenderState state = initRenderState();
                    state.transmissiveTraversals = transmissiveBounces;
                    #if FEATURE_FOG

                    state.fogMaterial.fogVolume = bvhIntersectFogVolumeHit(
                        ray.origin, - ray.direction,
                        materialIndexAttribute, materials,
                        state.fogMaterial
                    );

                    #endif

                    for ( int i = 0; i < bounces; i ++ ) {

                        sobolBounceIndex ++;

                        state.depth ++;
                        state.traversals = bounces - i;
                        state.firstRay = i == 0 && state.transmissiveTraversals == transmissiveBounces;

                        int hitType = traceScene( ray, state.fogMaterial, surfaceHit );

                        // check if we intersect any lights and accumulate the light contribution
                        // TODO: we can add support for light surface rendering in the else condition if we
                        // add the ability to toggle visibility of the the light
                        if ( ! state.firstRay && ! state.transmissiveRay ) {

                            LightRecord lightRec;
                            float lightDist = hitType == NO_HIT ? INFINITY : surfaceHit.dist;
                            for ( uint i = 0u; i < lights.count; i ++ ) {

                                if (
                                    intersectLightAtIndex( lights.tex, ray.origin, ray.direction, i, lightRec ) &&
                                    lightRec.dist < lightDist
                                ) {

                                    #if FEATURE_MIS

                                    // weight the contribution
                                    // NOTE: Only area lights are supported for forward sampling and can be hit
                                    float misWeight = misHeuristic( scatterRec.pdf, lightRec.pdf / lightsDenom );
                                    gl_FragColor.rgb += lightRec.emission * state.throughputColor * misWeight;

                                    #else

                                    gl_FragColor.rgb += lightRec.emission * state.throughputColor;

                                    #endif

                                }

                            }

                        }

                        if ( hitType == NO_HIT ) {

                            if ( state.firstRay || state.transmissiveRay ) {

                                gl_FragColor.rgb += sampleBackground( ray.direction, rand2( 2 ) ) * state.throughputColor;
                                gl_FragColor.a = backgroundAlpha;

                            } else {

                                #if FEATURE_MIS

                                // get the PDF of the hit envmap point
                                vec3 envColor;
                                float envPdf = sampleEquirect( envRotation3x3 * ray.direction, envColor );
                                envPdf /= lightsDenom;

                                // and weight the contribution
                                float misWeight = misHeuristic( scatterRec.pdf, envPdf );
                                gl_FragColor.rgb += environmentIntensity * envColor * state.throughputColor * misWeight;

                                #else

                                gl_FragColor.rgb +=
                                    environmentIntensity *
                                    sampleEquirectColor( envMapInfo.map, envRotation3x3 * ray.direction ) *
                                    state.throughputColor;

                                #endif

                            }
                            break;

                        }

                        uint materialIndex = uTexelFetch1D( materialIndexAttribute, surfaceHit.faceIndices.x ).r;
                        Material material = readMaterialInfo( materials, materialIndex );

                        #if FEATURE_FOG

                        if ( hitType == FOG_HIT ) {

                            material = state.fogMaterial;
                            state.accumulatedRoughness += 0.2;

                        } else if ( material.fogVolume ) {

                            state.fogMaterial = material;
                            state.fogMaterial.fogVolume = surfaceHit.side == 1.0;

                            ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );

                            i -= sign( state.transmissiveTraversals );
                            state.transmissiveTraversals -= sign( state.transmissiveTraversals );
                            continue;

                        }

                        #endif

                        // early out if this is a matte material
                        if ( material.matte && state.firstRay ) {

                            gl_FragColor = vec4( 0.0 );
                            break;

                        }

                        // if we've determined that this is a shadow ray and we've hit an item with no shadow casting
                        // then skip it
                        if ( ! material.castShadow && state.isShadowRay ) {

                            ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
                            continue;

                        }

                        SurfaceRecord surf = initSurfaceRecord();
                        if (
                            getSurfaceRecord(
                                material, surfaceHit, attributesArray, state.accumulatedRoughness,
                                surf
                            ) == SKIP_SURFACE
                        ) {

                            state.throughputColor *= surf.color;

                            // only allow a limited number of transparency discards otherwise we could
                            // crash the context with too long a loop.
                            i -= sign( state.transmissiveTraversals );
                            state.transmissiveTraversals -= sign( state.transmissiveTraversals );

                            ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
                            continue;

                        }

                        scatterRec = bsdfSample( - ray.direction, surf );
                        state.isShadowRay = scatterRec.specularPdf < rand( 4 );

                        bool isBelowSurface = ! surf.volumeParticle && dot( scatterRec.direction, surf.faceNormal ) < 0.0;
                        vec3 hitPoint = stepRayOrigin( ray.origin, ray.direction, isBelowSurface ? - surf.faceNormal : surf.faceNormal, surfaceHit.dist );

                        // next event estimation
                        #if FEATURE_MIS

                        gl_FragColor.rgb += directLightContribution( - ray.direction, surf, state, hitPoint );

                        #endif

                        // accumulate a roughness value to offset diffuse, specular, diffuse rays that have high contribution
                        // to a single pixel resulting in fireflies
                        // TODO: handle transmissive surfaces
                        if ( ! surf.volumeParticle && ! isBelowSurface ) {

                            // determine if this is a rough normal or not by checking how far off straight up it is
                            vec3 halfVector = normalize( - ray.direction + scatterRec.direction );
                            state.accumulatedRoughness += max(
                                sin( acosApprox( dot( halfVector, surf.normal ) ) ),
                                sin( acosApprox( dot( halfVector, surf.clearcoatNormal ) ) )
                            );

                            state.transmissiveRay = false;

                        }

                        // accumulate emissive color
                        gl_FragColor.rgb += ( surf.emission * state.throughputColor );

                        // skip the sample if our PDF or ray is impossible
                        if ( scatterRec.pdf <= 0.0 || ! isDirectionValid( scatterRec.direction, surf.normal, surf.faceNormal ) ) {

                            break;

                        }

                        // if we're bouncing around the inside a transmissive material then decrement
                        // perform this separate from a bounce
                        bool isTransmissiveRay = ! surf.volumeParticle && dot( scatterRec.direction, surf.faceNormal * surfaceHit.side ) < 0.0;
                        if ( ( isTransmissiveRay || isBelowSurface ) && state.transmissiveTraversals > 0 ) {

                            state.transmissiveTraversals --;
                            i --;

                        }

                        //

                        // handle throughput color transformation
                        // attenuate the throughput color by the medium color
                        if ( ! surf.frontFace ) {

                            state.throughputColor *= transmissionAttenuation( surfaceHit.dist, surf.attenuationColor, surf.attenuationDistance );

                        }

                        #if FEATURE_RUSSIAN_ROULETTE

                        // russian roulette path termination
                        // https://www.arnoldrenderer.com/research/physically_based_shader_design_in_arnold.pdf
                        uint minBounces = 3u;
                        float depthProb = float( state.depth < minBounces );

                        float rrProb = luminance( state.throughputColor * scatterRec.color / scatterRec.pdf );
                        rrProb /= luminance( state.throughputColor );
                        rrProb = sqrt( rrProb );
                        rrProb = max( rrProb, depthProb );
                        rrProb = min( rrProb, 1.0 );
                        if ( rand( 8 ) > rrProb ) {

                            break;

                        }

                        // perform sample clamping here to avoid bright pixels
                        state.throughputColor *= min( 1.0 / rrProb, 20.0 );

                        #endif

                        // adjust the throughput and discard and exit if we find discard the sample if there are any NaNs
                        state.throughputColor *= scatterRec.color / scatterRec.pdf;
                        if ( any( isnan( state.throughputColor ) ) || any( isinf( state.throughputColor ) ) ) {

                            break;

                        }

                        //

                        // prepare for next ray
                        ray.direction = scatterRec.direction;
                        ray.origin = hitPoint;

                    }

                    gl_FragColor.a *= opacity;

                    #if DEBUG_MODE == 1

                    // output the number of rays checked in the path and number of
                    // transmissive rays encountered.
                    gl_FragColor.rgb = vec3(
                        float( state.depth ),
                        transmissiveBounces - state.transmissiveTraversals,
                        0.0
                    );
                    gl_FragColor.a = 1.0;

                    #endif

                }

            `}),this.setValues(e)}};function*Oc(){let{_renderer:o,_fsQuad:e,_blendQuad:t,_primaryTarget:i,_blendTargets:n,_sobolTarget:s,_subframe:r,alpha:c,material:l}=this,m=new yr,f=new yr,u=t.material,[a,h]=n;for(;;){c?(u.opacity=this._opacityFactor/(this.samples+1),l.blending=Nc,l.opacity=1):(l.opacity=this._opacityFactor/(this.samples+1),l.blending=zc);let[g,T,d,y]=r,v=i.width,p=i.height;l.resolution.set(v*d,p*y),l.sobolTexture=s.texture,l.stratifiedTexture.init(20,l.bounces+l.transmissiveBounces+5),l.stratifiedTexture.next(),l.seed++;let b=this.tiles.x||1,x=this.tiles.y||1,w=b*x,S=Math.ceil(v*d),I=Math.ceil(p*y),A=Math.floor(g*v),R=Math.floor(T*p),F=Math.ceil(S/b),_=Math.ceil(I/x);for(let P=0;P<x;P++)for(let M=0;M<b;M++){let C=o.getRenderTarget(),B=o.autoClear,W=o.getScissorTest();o.getScissor(m),o.getViewport(f);let X=M,Z=P;if(!this.stableTiles){let he=this._currentTile%(b*x);X=he%b,Z=~~(he/b),this._currentTile=he+1}let Ie=x-Z-1;i.scissor.set(A+X*F,R+Ie*_,Math.min(F,S-X*F),Math.min(_,I-Ie*_)),i.viewport.set(A,R,S,I),o.setRenderTarget(i),o.setScissorTest(!0),o.autoClear=!1,e.render(o),o.setViewport(f),o.setScissor(m),o.setScissorTest(W),o.setRenderTarget(C),o.autoClear=B,c&&(u.target1=a.texture,u.target2=i.texture,o.setRenderTarget(h),t.render(o),o.setRenderTarget(C)),this.samples+=1/w,M===b-1&&P===x-1&&(this.samples=Math.round(this.samples)),yield}[a,h]=[h,a]}}var kn=new Ec,pt=class{get material(){return this._fsQuad.material}set material(e){this._fsQuad.material.removeEventListener("recompilation",this._compileFunction),e.addEventListener("recompilation",this._compileFunction),this._fsQuad.material=e}get target(){return this._alpha?this._blendTargets[1]:this._primaryTarget}set alpha(e){this._alpha!==e&&(e||(this._blendTargets[0].dispose(),this._blendTargets[1].dispose()),this._alpha=e,this.reset())}get alpha(){return this._alpha}get isCompiling(){return!!this._compilePromise}constructor(e){this.camera=null,this.tiles=new Lc(3,3),this.stableNoise=!1,this.stableTiles=!0,this.samples=0,this._subframe=new yr(0,0,1,1),this._opacityFactor=1,this._renderer=e,this._alpha=!1,this._fsQuad=new Y(new yi),this._blendQuad=new Y(new Zt),this._task=null,this._currentTile=0,this._compilePromise=null,this._sobolTarget=new ii().generate(e),this._primaryTarget=new xr(1,1,{format:gr,type:vr,depthBuffer:!1,magFilter:Ye,minFilter:Ye}),this._blendTargets=[new xr(1,1,{format:gr,type:vr,depthBuffer:!1,magFilter:Ye,minFilter:Ye}),new xr(1,1,{format:gr,type:vr,depthBuffer:!1,magFilter:Ye,minFilter:Ye})],this._compileFunction=()=>{let t=this.compileMaterial(this._fsQuad._mesh);t.then(()=>{this._compilePromise===t&&(this._compilePromise=null)}),this._compilePromise=t},this.material.addEventListener("recompilation",this._compileFunction)}compileMaterial(){return this._renderer.compileAsync(this._fsQuad._mesh)}setCamera(e){let{material:t}=this;t.cameraWorldMatrix.copy(e.matrixWorld),t.invProjectionMatrix.copy(e.projectionMatrixInverse),t.physicalCamera.updateFrom(e);let i=0;e.projectionMatrix.elements[15]>0&&(i=1),e.isEquirectCamera&&(i=2),t.setDefine("CAMERA_TYPE",i),this.camera=e}setSize(e,t){e=Math.ceil(e),t=Math.ceil(t),!(this._primaryTarget.width===e&&this._primaryTarget.height===t)&&(this._primaryTarget.setSize(e,t),this._blendTargets[0].setSize(e,t),this._blendTargets[1].setSize(e,t),this.reset())}getSize(e){e.x=this._primaryTarget.width,e.y=this._primaryTarget.height}dispose(){this._primaryTarget.dispose(),this._blendTargets[0].dispose(),this._blendTargets[1].dispose(),this._sobolTarget.dispose(),this._fsQuad.dispose(),this._blendQuad.dispose(),this._task=null}reset(){let{_renderer:e,_primaryTarget:t,_blendTargets:i}=this,n=e.getRenderTarget(),s=e.getClearAlpha();e.getClearColor(kn),e.setRenderTarget(t),e.setClearColor(0,0),e.clearColor(),this.alpha&&(e.setRenderTarget(i[0]),e.setClearColor(0,0),e.clearColor(),e.setRenderTarget(i[1]),e.setClearColor(0,0),e.clearColor()),e.setClearColor(kn,s),e.setRenderTarget(n),this.samples=0,this._task=null,this.material.stratifiedTexture.stableNoise=this.stableNoise,this.stableNoise&&(this.material.seed=0,this.material.stratifiedTexture.reset())}update(){this.material.onBeforeRender(),!this.isCompiling&&(this._task||(this._task=Oc.call(this)),this._task.next())}};import{Color as Wn,Vector3 as Yc}from"./three.module.js";import{ClampToEdgeWrapping as kc,Color as Hc,DataTexture as Uc,EquirectangularReflectionMapping as Vc,LinearFilter as Hn,RepeatWrapping as Wc,RGBAFormat as Gc,Spherical as qc,Vector2 as Vn,FloatType as $c}from"./three.module.js";var Ae=new Vn,Un=new Vn,bi=new qc,Ti=new Hc,wi=class extends Uc{constructor(e=512,t=512){super(new Float32Array(e*t*4),e,t,Gc,$c,Vc,Wc,kc,Hn,Hn),this.generationCallback=null}update(){this.dispose(),this.needsUpdate=!0;let{data:e,width:t,height:i}=this.image;for(let n=0;n<t;n++)for(let s=0;s<i;s++){Un.set(t,i),Ae.set(n/t,s/i),Ae.x-=.5,Ae.y=1-Ae.y,bi.theta=Ae.x*2*Math.PI,bi.phi=Ae.y*Math.PI,bi.radius=1,this.generationCallback(bi,Ae,Un,Ti);let c=4*(s*t+n);e[c+0]=Ti.r,e[c+1]=Ti.g,e[c+2]=Ti.b,e[c+3]=1}}copy(e){return super.copy(e),this.generationCallback=e.generationCallback,this}};var Gn=new Yc,Si=class extends wi{constructor(e=512){super(e,e),this.topColor=new Wn().set(16777215),this.bottomColor=new Wn().set(0),this.exponent=2,this.generationCallback=(t,i,n,s)=>{Gn.setFromSpherical(t);let r=Gn.y*.5+.5;s.lerpColors(this.bottomColor,this.topColor,r**this.exponent)}}copy(e){return super.copy(e),this.topColor.copy(e.topColor),this.bottomColor.copy(e.bottomColor),this}};import{ShaderMaterial as jc}from"./three.module.js";var _i=class extends jc{get map(){return this.uniforms.map.value}set map(e){this.uniforms.map.value=e}get opacity(){return this.uniforms.opacity.value}set opacity(e){this.uniforms&&(this.uniforms.opacity.value=e)}constructor(e){super({uniforms:{map:{value:null},opacity:{value:1}},vertexShader:`
                varying vec2 vUv;
                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }
            `,fragmentShader:`
                uniform sampler2D map;
                uniform float opacity;
                varying vec2 vUv;

                vec4 clampedTexelFatch( sampler2D map, ivec2 px, int lod ) {

                    vec4 res = texelFetch( map, ivec2( px.x, px.y ), 0 );

                    #if defined( TONE_MAPPING )

                    res.xyz = toneMapping( res.xyz );

                    #endif

                      return linearToOutputTexel( res );

                }

                void main() {

                    vec2 size = vec2( textureSize( map, 0 ) );
                    vec2 pxUv = vUv * size;
                    vec2 pxCurr = floor( pxUv );
                    vec2 pxFrac = fract( pxUv ) - 0.5;
                    vec2 pxOffset;
                    pxOffset.x = pxFrac.x > 0.0 ? 1.0 : - 1.0;
                    pxOffset.y = pxFrac.y > 0.0 ? 1.0 : - 1.0;

                    vec2 pxNext = clamp( pxOffset + pxCurr, vec2( 0.0 ), size - 1.0 );
                    vec2 alpha = abs( pxFrac );

                    vec4 p1 = mix(
                        clampedTexelFatch( map, ivec2( pxCurr.x, pxCurr.y ), 0 ),
                        clampedTexelFatch( map, ivec2( pxNext.x, pxCurr.y ), 0 ),
                        alpha.x
                    );

                    vec4 p2 = mix(
                        clampedTexelFatch( map, ivec2( pxCurr.x, pxNext.y ), 0 ),
                        clampedTexelFatch( map, ivec2( pxNext.x, pxNext.y ), 0 ),
                        alpha.x
                    );

                    gl_FragColor = mix( p1, p2, alpha.y );
                    gl_FragColor.a *= opacity;
                    #include <premultiplied_alpha_fragment>

                }
            `}),this.setValues(e)}};import{DataTexture as Xc,DataUtils as Qc,EquirectangularReflectionMapping as Kc,FloatType as Zc,HalfFloatType as Jc,LinearFilter as el,LinearMipMapLinearFilter as tl,RGBAFormat as il,RepeatWrapping as qn,ShaderMaterial as rl,WebGLRenderTarget as ol}from"./three.module.js";var br=class extends rl{constructor(){super({uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:`
                varying vec2 vUv;
                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }`,fragmentShader:`
                #define ENVMAP_TYPE_CUBE_UV

                uniform samplerCube envMap;
                uniform float flipEnvMap;
                varying vec2 vUv;

                #include <common>
                #include <cube_uv_reflection_fragment>

                ${vi}

                void main() {

                    vec3 rayDirection = equirectUvToDirection( vUv );
                    rayDirection.x *= flipEnvMap;
                    gl_FragColor = textureCube( envMap, rayDirection );

                }`}),this.depthWrite=!1,this.depthTest=!1}},gt=class{constructor(e){this._renderer=e,this._quad=new Y(new br)}generate(e,t=null,i=null){if(!e.isCubeTexture)throw new Error("CubeToEquirectMaterial: Source can only be cube textures.");let n=e.images[0],s=this._renderer,r=this._quad;t===null&&(t=4*n.height),i===null&&(i=2*n.height);let c=new ol(t,i,{type:Zc,colorSpace:n.colorSpace}),l=n.height,m=Math.log2(l)-2,f=1/l,u=1/(3*Math.max(Math.pow(2,m),112));r.material.defines.CUBEUV_MAX_MIP=`${m}.0`,r.material.defines.CUBEUV_TEXEL_WIDTH=u,r.material.defines.CUBEUV_TEXEL_HEIGHT=f,r.material.uniforms.envMap.value=e,r.material.uniforms.flipEnvMap.value=e.isRenderTargetTexture?1:-1,r.material.needsUpdate=!0;let a=s.getRenderTarget(),h=s.autoClear;s.autoClear=!0,s.setRenderTarget(c),r.render(s),s.setRenderTarget(a),s.autoClear=h;let g=new Uint16Array(t*i*4),T=new Float32Array(t*i*4);s.readRenderTargetPixels(c,0,0,t,i,T),c.dispose();for(let y=0,v=T.length;y<v;y++)g[y]=Qc.toHalfFloat(T[y]);let d=new Xc(g,t,i,il,Jc);return d.minFilter=tl,d.magFilter=el,d.wrapS=qn,d.wrapT=qn,d.mapping=Kc,d.needsUpdate=!0,d}dispose(){this._quad.dispose()}};function ul(o){return o.extensions.get("EXT_float_blend")}var je=new Yn,Tr=class{get multipleImportanceSampling(){return!!this._pathTracer.material.defines.FEATURE_MIS}set multipleImportanceSampling(e){this._pathTracer.material.setDefine("FEATURE_MIS",e?1:0)}get transmissiveBounces(){return this._pathTracer.material.transmissiveBounces}set transmissiveBounces(e){this._pathTracer.material.transmissiveBounces=e}get bounces(){return this._pathTracer.material.bounces}set bounces(e){this._pathTracer.material.bounces=e}get filterGlossyFactor(){return this._pathTracer.material.filterGlossyFactor}set filterGlossyFactor(e){this._pathTracer.material.filterGlossyFactor=e}get samples(){return this._pathTracer.samples}get target(){return this._pathTracer.target}get tiles(){return this._pathTracer.tiles}get stableNoise(){return this._pathTracer.stableNoise}set stableNoise(e){this._pathTracer.stableNoise=e}get isCompiling(){return!!this._pathTracer.isCompiling}constructor(e){this._renderer=e,this._generator=new Kt,this._pathTracer=new pt(e),this._queueReset=!1,this._timer=new al,this._timerStart=0,this._compilePromise=null,this._lowResPathTracer=new pt(e),this._lowResPathTracer.tiles.set(1,1),this._quad=new Y(new _i({map:null,transparent:!0,blending:$n,premultipliedAlpha:e.getContextAttributes().premultipliedAlpha})),this._materials=null,this._previousEnvironment=null,this._previousBackground=null,this._internalBackground=null,this.renderDelay=100,this.minSamples=5,this.fadeDuration=500,this.enablePathTracing=!0,this.pausePathTracing=!1,this.dynamicLowRes=!1,this.lowResScale=.25,this.renderScale=1,this.synchronizeRenderSize=!0,this.rasterizeScene=!0,this.renderToCanvas=!0,this.textureSize=new Yn(1024,1024),this.rasterizeSceneCallback=(t,i)=>{this._renderer.render(t,i)},this.renderToCanvasCallback=(t,i,n)=>{let s=i.autoClear;i.autoClear=!1,n.render(i),i.autoClear=s},this.setScene(new sl,new nl)}setBVHWorker(e){this._generator.setBVHWorker(e)}setScene(e,t,i={}){e.updateMatrixWorld(!0),t.updateMatrixWorld();let n=this._generator;if(n.setObjects(e),this._buildAsync)return n.generateAsync(i.onProgress).then(s=>this._updateFromResults(e,t,s));{let s=n.generate();return this._updateFromResults(e,t,s)}}setSceneAsync(...e){this._buildAsync=!0;let t=this.setScene(...e);return this._buildAsync=!1,t}setCamera(e){this.camera=e,this.updateCamera()}updateCamera(){let e=this.camera;e.updateMatrixWorld(),this._pathTracer.setCamera(e),this._lowResPathTracer.setCamera(e),this.reset()}updateMaterials(){let e=this._pathTracer.material,t=this._renderer,i=this._materials,n=this.textureSize,s=Jo(i);e.textures.setTextures(t,s,n.x,n.y),e.materials.updateFrom(i,s),this.reset()}updateLights(){let e=this.scene,t=this._renderer,i=this._pathTracer.material,n=en(e),s=Zo(n);i.lights.updateFrom(n,s),i.iesProfiles.setTextures(t,s),this.reset()}updateEnvironment(){let e=this.scene,t=this._pathTracer.material;if(this._internalBackground&&(this._internalBackground.dispose(),this._internalBackground=null),t.backgroundBlur=e.backgroundBlurriness,t.backgroundIntensity=e.backgroundIntensity??1,t.backgroundRotation.makeRotationFromEuler(e.backgroundRotation).invert(),e.background===null)t.backgroundMap=null,t.backgroundAlpha=0;else if(e.background.isColor){this._colorBackground=this._colorBackground||new Si(16);let i=this._colorBackground;i.topColor.equals(e.background)||(i.topColor.set(e.background),i.bottomColor.set(e.background),i.update()),t.backgroundMap=i,t.backgroundAlpha=1}else if(e.background.isCubeTexture){if(e.background!==this._previousBackground){let i=new gt(this._renderer).generate(e.background);this._internalBackground=i,t.backgroundMap=i,t.backgroundAlpha=1}}else t.backgroundMap=e.background,t.backgroundAlpha=1;if(t.environmentIntensity=e.environment!==null?e.environmentIntensity??1:0,t.environmentRotation.makeRotationFromEuler(e.environmentRotation).invert(),this._previousEnvironment!==e.environment&&e.environment!==null)if(e.environment.isCubeTexture){let i=new gt(this._renderer).generate(e.environment);t.envMapInfo.updateFrom(i)}else t.envMapInfo.updateFrom(e.environment);this._previousEnvironment=e.environment,this._previousBackground=e.background,this.reset()}_updateFromResults(e,t,i){let{materials:n,geometry:s,bvh:r,bvhChanged:c,needsMaterialIndexUpdate:l}=i;this._materials=n;let f=this._pathTracer.material;return c&&(f.bvh.updateFrom(r),f.attributesArray.updateFrom(s.attributes.normal,s.attributes.tangent,s.attributes.uv,s.attributes.color)),l&&f.materialIndexAttribute.updateFrom(s.attributes.materialIndex),this._previousScene=e,this.scene=e,this.camera=t,this.updateCamera(),this.updateMaterials(),this.updateEnvironment(),this.updateLights(),i}renderSample(){let e=this._lowResPathTracer,t=this._pathTracer,i=this._renderer,n=this._timer,s=this._quad;this._updateScale(),this._queueReset&&(t.reset(),e.reset(),this._queueReset=!1,s.material.opacity=0,n.reset(),this._timerStart=n.getElapsed()),n.update();let r=n.getDelta()*1e3,c=(n.getElapsed()-this._timerStart)*1e3;if(!this.pausePathTracing&&this.enablePathTracing&&this.renderDelay<=c&&!this.isCompiling&&t.update(),t.alpha=t.material.backgroundAlpha!==1||!ul(i),this.dynamicLowRes&&(e.alpha=t.alpha),this.renderToCanvas){let l=this._renderer,m=this.minSamples;if(c>=this.renderDelay&&this.samples>=this.minSamples&&(this.fadeDuration!==0?s.material.opacity=Math.min(s.material.opacity+r/this.fadeDuration,1):s.material.opacity=1),!this.enablePathTracing||this.samples<m||s.material.opacity<1){if(this.dynamicLowRes&&!this.isCompiling){e.samples<1&&(e.material=t.material,e.update());let f=s.material.opacity;s.material.opacity=1-s.material.opacity,s.material.map=e.target.texture,s.render(l),s.material.opacity=f}(!this.dynamicLowRes&&this.rasterizeScene||this.dynamicLowRes&&this.isCompiling)&&this.rasterizeSceneCallback(this.scene,this.camera)}this.enablePathTracing&&s.material.opacity>0&&(s.material.opacity<1&&(s.material.blending=this.dynamicLowRes?ll:cl),s.material.map=t.target.texture,this.renderToCanvasCallback(t.target,l,s),s.material.blending=$n)}}reset(){this._queueReset=!0,this._pathTracer.samples=0}dispose(){this._timer.dispose(),this._quad.dispose(),this._quad.material.dispose(),this._pathTracer.dispose(),this._lowResPathTracer.dispose()}_updateScale(){if(this.synchronizeRenderSize){this._renderer.getDrawingBufferSize(je);let e=Math.floor(this.renderScale*je.x),t=Math.floor(this.renderScale*je.y);if(this._pathTracer.getSize(je),je.x!==e||je.y!==t){let i=this.lowResScale;this._pathTracer.setSize(e,t),this._lowResPathTracer.setSize(Math.floor(e*i),Math.floor(t*i))}}}};import{NoBlending as fl}from"./three.module.js";var wr=class extends re{constructor(e){super({blending:fl,transparent:!1,depthWrite:!1,depthTest:!1,defines:{USE_SLIDER:0},uniforms:{sigma:{value:5},threshold:{value:.03},kSigma:{value:1},map:{value:null},opacity:{value:1}},vertexShader:`

                varying vec2 vUv;

                void main() {

                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                }

            `,fragmentShader:`

                //~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
                //  Copyright (c) 2018-2019 Michele Morrone
                //  All rights reserved.
                //
                //  https://michelemorrone.eu - https://BrutPitt.com
                //
                //  me@michelemorrone.eu - brutpitt@gmail.com
                //  twitter: @BrutPitt - github: BrutPitt
                //
                //  https://github.com/BrutPitt/glslSmartDeNoise/
                //
                //  This software is distributed under the terms of the BSD 2-Clause license
                //~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

                uniform sampler2D map;

                uniform float sigma;
                uniform float threshold;
                uniform float kSigma;
                uniform float opacity;

                varying vec2 vUv;

                #define INV_SQRT_OF_2PI 0.39894228040143267793994605993439
                #define INV_PI 0.31830988618379067153776752674503

                // Parameters:
                //	 sampler2D tex	 - sampler image / texture
                //	 vec2 uv		   - actual fragment coord
                //	 float sigma  >  0 - sigma Standard Deviation
                //	 float kSigma >= 0 - sigma coefficient
                //		 kSigma * sigma  -->  radius of the circular kernel
                //	 float threshold   - edge sharpening threshold
                vec4 smartDeNoise( sampler2D tex, vec2 uv, float sigma, float kSigma, float threshold ) {

                    float radius = round( kSigma * sigma );
                    float radQ = radius * radius;

                    float invSigmaQx2 = 0.5 / ( sigma * sigma );
                    float invSigmaQx2PI = INV_PI * invSigmaQx2;

                    float invThresholdSqx2 = 0.5 / ( threshold * threshold );
                    float invThresholdSqrt2PI = INV_SQRT_OF_2PI / threshold;

                    vec4 centrPx = texture2D( tex, uv );
                    bool centerValid = ! any( isnan( centrPx ) ) && ! any( isinf( centrPx ) );
                    centrPx.rgb *= centrPx.a;
                    centerValid = centerValid && ! any( isnan( centrPx ) ) && ! any( isinf( centrPx ) );

                    float zBuff = 0.0;
                    vec4 aBuff = vec4( 0.0 );
                    vec2 size = vec2( textureSize( tex, 0 ) );

                    vec2 d;
                    for ( d.x = - radius; d.x <= radius; d.x ++ ) {

                        float pt = sqrt( radQ - d.x * d.x );

                        for ( d.y = - pt; d.y <= pt; d.y ++ ) {

                            float blurFactor = exp( - dot( d, d ) * invSigmaQx2 ) * invSigmaQx2PI;

                            vec4 walkPx = texture2D( tex, uv + d / size );
                            if ( any( isnan( walkPx ) ) || any( isinf( walkPx ) ) ) continue;
                            walkPx.rgb *= walkPx.a;
                            if ( any( isnan( walkPx ) ) || any( isinf( walkPx ) ) ) continue;

                            float deltaFactor = invThresholdSqrt2PI * blurFactor;
                            if ( centerValid ) {
                                vec4 dC = walkPx - centrPx;
                                deltaFactor *= exp( - dot( dC.rgba, dC.rgba ) * invThresholdSqx2 );
                            }

                            zBuff += deltaFactor;
                            aBuff += deltaFactor * walkPx;

                        }

                    }

                    return zBuff > 0.0 ? aBuff / zBuff : centrPx;

                }

                void main() {

                    gl_FragColor = smartDeNoise( map, vec2( vUv.x, vUv.y ), sigma, kSigma, threshold );
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                    #include <premultiplied_alpha_fragment>

                    gl_FragColor.a *= opacity;

                }

            `}),this.setValues(e)}};export{wr as DenoiseMaterial,Y as FullScreenQuad,ft as PhysicalCamera,Tr as WebGLPathTracer};

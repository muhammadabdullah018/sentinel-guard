import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type WebGLRenderer } from "three";
import { STUDIO, tiles } from "./scene";

/**
 * The source of public/metal/studio.webp. The site does not load this file: filtering the light for rough metal
 * needs a shader that takes more than a second to compile, so it was done once and the result is a picture.
 *
 * A photo studio written as one function of direction: a bright grey room, white strip lights, black flags for contrast.
 * Returns the filtered light as grey bytes, laid out as tiles() says. Save them without loss.
 */
export function bakeStudio(renderer: WebGLRenderer) {
  const material = new ShaderMaterial({
    side: BackSide, depthWrite: false,
    vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;
      float box(vec3 n,vec3 c,vec3 up,vec2 size,float soft){
        c=normalize(c);vec3 u=normalize(cross(up,c)),v=cross(c,u);float k=dot(n,c);if(k<=0.)return 0.;
        vec2 p=abs(vec2(dot(n,u),dot(n,v))/k);
        return (1.-smoothstep(size.x-soft,size.x+soft,p.x))*(1.-smoothstep(size.y-soft,size.y+soft,p.y));
      }
      // A light that runs along the bar, at an angle around it: 90 is straight above, 0 is the right side.
      float strip(vec3 n,float deg,float width,float soft){float a=radians(deg);return box(n,vec3(cos(a),sin(a),.05),vec3(0,0,1),vec2(width,6.),soft);}
      void main(){vec3 n=normalize(d);
        float l=mix(.66,.9,smoothstep(-.9,.9,n.y))-.1*smoothstep(-.2,1.,-n.z);
        l+=1.05*box(n,vec3(-.78,-.12,.5),vec3(.2,1,0),vec2(.12,.6),.2);
        l=mix(l,.34,strip(n,121.,.1,.08));
        l=mix(l,1.9,strip(n,84.,.3,.1));
        l=mix(l,.42,strip(n,43.,.13,.12));
        l=mix(l,1.5,strip(n,14.,.09,.06));
        l=mix(l,.46,strip(n,-56.,.3,.3));
        gl_FragColor=vec4(vec3(l),1.);}`,
  });
  const room = new Scene(), ball = new SphereGeometry(10, 48, 32);
  room.add(new Mesh(ball, material));
  const maker = new PMREMGenerator(renderer);
  const target = maker.fromScene(room, 0, 0.1, 100, { size: STUDIO.size });
  const gl = renderer.getContext() as WebGL2RenderingContext, frame = gl.createFramebuffer();
  const texture = (renderer.properties.get(target.texture) as { __webglTexture: WebGLTexture }).__webglTexture;
  const grey = new Uint8Array(STUDIO.size * 6 * STUDIO.height);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  // three reads a cube it was given as seen from inside, and one it drew itself as seen from outside. So left and right change places.
  for (const { level, face: seenFrom, size, left, top } of tiles()) {
    const face = seenFrom < 2 ? 1 - seenFrom : seenFrom;
    const seen = new Float32Array(size * size * 4);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, texture, level);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, seen);
    // Stored as a square root, so 256 steps are enough for the dark parts too.
    for (let i = 0; i < size * size; i++) grey[(top + Math.floor(i / size)) * STUDIO.size * 6 + left + size - 1 - (i % size)] = Math.round(255 * Math.sqrt(Math.min(1, seen[i * 4] / STUDIO.brightest)));
  }
  gl.deleteFramebuffer(frame);
  maker.dispose(); target.dispose(); ball.dispose(); material.dispose();
  return grey;
}

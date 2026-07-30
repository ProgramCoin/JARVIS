/* Ambient illumination behind the reactor */
export function Glow() {
    return (
        <div
            className="reactor-v2__glow"
            aria-hidden="true"
        >
            <span className="reactor-v2__glow-inner" />
            <span className="reactor-v2__glow-outer" />
        </div>
    );
}
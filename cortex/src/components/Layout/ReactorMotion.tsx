// React utilities
import {
    useLayoutEffect,
    useRef,
    useState,
} from "react";

import type {
    ReactNode,
} from "react";


// Component styles
import "./reactor-motion.css";


interface ReactorMotionProps {
    docked: boolean;
    children: ReactNode;
}


// Animate the reactor between its workspace positions
export default function ReactorMotion({
    docked,
    children,
}: ReactorMotionProps) {
    // Store the animated reactor element
    const reactorRef =
        useRef<HTMLDivElement | null>(null);

    // Store its previous screen position
    const previousRectRef =
        useRef<DOMRect | null>(null);

    // Store its previous dock state
    const previousDockedRef =
        useRef(docked);

    // Control the final docking pulse
    const [
        isDockPulseActive,
        setIsDockPulseActive,
    ] = useState(false);


    /*
     * Measure the reactor after the layout changes,
     * then animate it from its previous position.
     */
    useLayoutEffect(() => {
        const reactor =
            reactorRef.current;

        if (!reactor) {
            return;
        }


        const currentRect =
            reactor.getBoundingClientRect();

        const previousRect =
            previousRectRef.current;

        const wasDocked =
            previousDockedRef.current;


        if (previousRect) {
            const previousCenterX =
                previousRect.left +
                previousRect.width / 2;

            const previousCenterY =
                previousRect.top +
                previousRect.height / 2;

            const currentCenterX =
                currentRect.left +
                currentRect.width / 2;

            const currentCenterY =
                currentRect.top +
                currentRect.height / 2;


            const deltaX =
                previousCenterX -
                currentCenterX;

            const deltaY =
                previousCenterY -
                currentCenterY;


            // Scale values for the old and new positions
            const startScale =
                wasDocked
                    ? 0.78
                    : 1;

            const endScale =
                docked
                    ? 0.78
                    : 1;


            // Cancel any unfinished animations
            reactor
                .getAnimations()
                .forEach((animation) => {
                    animation.cancel();
                });


            // Reset any previous pulse before moving again
            setIsDockPulseActive(false);


            /*
             * Travel along a shallow arc.
             *
             * The reactor begins at its old position,
             * rises slightly during movement,
             * gently overshoots the dock,
             * then settles into place.
             */
            const movementAnimation =
                reactor.animate(
                    [
                        {
                            transform: `
                                translate3d(
                                    ${deltaX}px,
                                    ${deltaY}px,
                                    0
                                )
                                scale(${startScale})
                            `,

                            filter:
                                "brightness(1) drop-shadow(0 0 0 rgba(53, 231, 255, 0))",
                        },

                        {
                            offset: 0.48,

                            transform: `
                                translate3d(
                                    ${deltaX * 0.48}px,
                                    ${deltaY * 0.48 - 28}px,
                                    0
                                )
                                scale(${(
                                    startScale +
                                    endScale
                                ) / 2})
                            `,

                            filter:
                                "brightness(1.12) drop-shadow(0 0 18px rgba(53, 231, 255, 0.35))",
                        },

                        {
                            offset: 0.82,

                            transform: `
        translate3d(
            ${docked ? 4 : -4}px,
            2px,
            0
        )
        scale(${endScale * 0.995})
    `,

                            filter:
                                "brightness(1.14) drop-shadow(0 0 20px rgba(53, 231, 255, 0.38))",
                        },

                        {
                            transform: `
                                translate3d(
                                    0,
                                    0,
                                    0
                                )
                                scale(${endScale})
                            `,

                            filter:
                                "brightness(1) drop-shadow(0 0 0 rgba(53, 231, 255, 0))",
                        },
                    ],
                    {
                        duration: 1050,

                        delay: docked
                            ? 50
                            : 0,

                        easing:
                            "cubic-bezier(0.22,1,0.36,1)",

                        /*
                         * Hold the first animation frame during the delay.
                         * This prevents the reactor from appearing docked
                         * before its movement begins.
                         */
                        fill: "backwards",
                    },
                );


            // Pulse once after docking finishes
            movementAnimation.onfinish = () => {
                if (!docked) {
                    return;
                }

                requestAnimationFrame(() => {
                    setIsDockPulseActive(true);
                });
            };


            movementAnimation.oncancel = () => {
                setIsDockPulseActive(false);
            };
        }


        previousRectRef.current =
            currentRect;

        previousDockedRef.current =
            docked;
    }, [docked]);


    /*
     * Remove the pulse class after its CSS animation ends,
     * allowing it to play again on the next docking event.
     */
    useLayoutEffect(() => {
        const reactor =
            reactorRef.current;

        if (
            !reactor ||
            !isDockPulseActive
        ) {
            return;
        }


        const handleAnimationEnd = (
            event: AnimationEvent,
        ) => {
            if (
                event.animationName !==
                "reactor-dock-pulse"
            ) {
                return;
            }

            setIsDockPulseActive(false);
        };


        reactor.addEventListener(
            "animationend",
            handleAnimationEnd,
        );


        return () => {
            reactor.removeEventListener(
                "animationend",
                handleAnimationEnd,
            );
        };
    }, [isDockPulseActive]);


    /*
     * Keep the stored position current when
     * the browser or workspace changes size.
     */
    useLayoutEffect(() => {
        const updateStoredPosition = () => {
            const reactor =
                reactorRef.current;

            if (!reactor) {
                return;
            }

            previousRectRef.current =
                reactor.getBoundingClientRect();
        };


        window.addEventListener(
            "resize",
            updateStoredPosition,
        );


        return () => {
            window.removeEventListener(
                "resize",
                updateStoredPosition,
            );
        };
    }, []);


    return (
        <div
            ref={reactorRef}
            className={[
                "reactor-motion",

                docked
                    ? "reactor-motion--docked"
                    : "",

                isDockPulseActive
                    ? "reactor-motion--dock-pulse"
                    : "",
            ]
                .filter(Boolean)
                .join(" ")}
        >
            {children}
        </div>
    );
}
! =============================================================================
!  springs.f90  ·  Fortran 2008
!  Numerical heart of the film's "squash & stretch": damped harmonic
!  oscillators integrated with classic 4th-order Runge–Kutta.
!
!  Step responses  (x: 0 → 1, overshoot and settle) drive pops, landings,
!  bounces and every "boing"; impulse responses (x: 0 → kick → 0) drive the
!  jiggle of a head after a bonk or the wobble of antennae.
!
!  usage: springs > springs.json
! =============================================================================
program springs
  implicit none
  integer, parameter :: dp = kind(1.0d0)
  real(dp), parameter :: pi = 3.141592653589793_dp
  real(dp), parameter :: rate = 120.0_dp        ! samples per second
  real(dp), parameter :: duration = 2.5_dp      ! seconds
  integer,  parameter :: substeps = 10          ! RK4 steps per sample
  integer,  parameter :: nsamp = nint(rate * duration) + 1

  character(len=8) :: names(7)
  real(dp) :: freq(7), zeta(7)
  logical  :: impulse(7)
  real(dp) :: curve(nsamp), overshoot
  integer  :: i, j

  names   = [character(len=8) :: 'bouncy', 'snappy', 'wobbly', 'soft', 'jelly', 'jiggle', 'antenna']
  freq    = [2.2_dp, 3.2_dp, 1.6_dp, 1.4_dp, 4.2_dp, 3.6_dp, 2.6_dp]
  zeta    = [0.26_dp, 0.48_dp, 0.17_dp, 0.72_dp, 0.12_dp, 0.16_dp, 0.10_dp]
  impulse = [.false., .false., .false., .false., .false., .true., .true.]

  write (*, '(a)') '{'
  write (*, '(a, f6.1, a, f5.2, a)') ' "rate": ', rate, ', "duration": ', duration, ','
  write (*, '(a)') ' "curves": {'
  do i = 1, size(names)
     call simulate(2.0_dp * pi * freq(i), zeta(i), impulse(i), curve)
     write (*, '(3a)', advance='no') '  "', trim(names(i)), '": ['
     do j = 1, nsamp
        write (*, '(f8.5)', advance='no') curve(j)
        if (j < nsamp) write (*, '(a)', advance='no') ','
     end do
     if (i < size(names)) then
        write (*, '(a)') '],'
     else
        write (*, '(a)') ']'
     end if
     overshoot = maxval(curve)
     write (0, '(a, a8, a, f5.2, a, f5.2, a, f6.3)') '[f90] spring ', names(i), ' f=', freq(i), &
          ' Hz  zeta=', zeta(i), '  peak=', overshoot
  end do
  write (*, '(a)') ' }'
  write (*, '(a)') '}'

contains

  ! x'' = -w^2 (x - target) - 2 zeta w x'
  pure subroutine deriv(w, z, target, x, v, dx, dv)
    real(dp), intent(in)  :: w, z, target, x, v
    real(dp), intent(out) :: dx, dv
    dx = v
    dv = -w * w * (x - target) - 2.0_dp * z * w * v
  end subroutine deriv

  subroutine simulate(w, z, is_impulse, out)
    real(dp), intent(in)  :: w, z
    logical,  intent(in)  :: is_impulse
    real(dp), intent(out) :: out(:)
    real(dp) :: x, v, h, target, peak
    real(dp) :: k1x, k1v, k2x, k2v, k3x, k3v, k4x, k4v
    integer  :: n, s

    h = 1.0_dp / (rate * substeps)
    if (is_impulse) then
       x = 0.0_dp; v = w; target = 0.0_dp       ! a kick; normalised below
    else
       x = 0.0_dp; v = 0.0_dp; target = 1.0_dp   ! a step to 1
    end if
    do n = 1, size(out)
       out(n) = x
       do s = 1, substeps
          call deriv(w, z, target, x, v, k1x, k1v)
          call deriv(w, z, target, x + 0.5_dp * h * k1x, v + 0.5_dp * h * k1v, k2x, k2v)
          call deriv(w, z, target, x + 0.5_dp * h * k2x, v + 0.5_dp * h * k2v, k3x, k3v)
          call deriv(w, z, target, x + h * k3x, v + h * k3v, k4x, k4v)
          x = x + h / 6.0_dp * (k1x + 2.0_dp * k2x + 2.0_dp * k3x + k4x)
          v = v + h / 6.0_dp * (k1v + 2.0_dp * k2v + 2.0_dp * k3v + k4v)
       end do
    end do
    if (is_impulse) then
       peak = maxval(abs(out))
       if (peak > 0.0_dp) out = out / peak
    end if
  end subroutine simulate

end program springs
